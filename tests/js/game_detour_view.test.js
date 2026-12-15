"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom");

function setup(t, game="40k") {
  const {window:w} = new JSDOM("<main></main>", {runScripts:"outside-only"});
  t.after(() => w.close());
  for (const name of ["game_interchange","game_models","game_screen","game_traffic","game_detour","game_detour_view","game_model_view"])
    w.eval(fs.readFileSync(path.join(__dirname,"../../web",name+".js"),"utf8"));
  const host = w.document.querySelector("main");
  const model = (id,x,y,hp=1) => ({id,pos:[x,y],hp,maxHp:1,base:{shape:"round",widthMm:25.4,heightMm:25.4}});
  const own = {version:1,step:4,game,unitId:"A",unitName:"Warriors",side:"A",objectives:[],
    models:[model("m1",10,10),model("m2",11,11,0),model("m3",10,game==="aos" ? 11.25 : 12)],
    ...(game === "40k" ? {rulesVersion:"40k-11e-autonomous-practice-1",domainVersion:"40k-11e-practice-4"} :
      {rulesVersion:"aos-4e-autonomous-practice-15",domainVersion:"aos-4e-practice-9"})};
  const foe = (id,x,y,name) => ({...own,side:"B",unitId:id,unitName:name,models:[model(id+"1",x,y)]});
  const foes = [foe("x",25,25,"Other"),foe("y",15,14,"Boyz <img onerror=x>"),foe("z",16,14.5,"Boyz")];
  const mount = (scene={own,foes}) => {
    w.WHGameModelView.mount(host,own,{open:true,screen:()=>scene});
    host.querySelector('[data-model-view="detour"]').click();
  };
  const get = key => host.querySelector("[data-detour-"+key+"]");
  const change = (key,value) => {
    get(key).value=value;
    get(key).dispatchEvent(new w.Event("change",{bubbles:true}));
  };
  return {own,foes,mount,get,change,host,w};
}

test("predict a detour for all bases, inspect the closest leg and trace other bases without changing the guess", t => {
  const {own,foes,mount,get,change,host,w} = setup(t);
  const before = JSON.stringify({own,foes});
  mount();
  assert.match(get("foes").textContent,/onerror/);
  assert.equal(host.querySelector("img"),null);
  assert.deepEqual([...host.querySelectorAll("[data-detour-foe]:checked")].map(c=>c.value),["y","z"]);
  change("dir",2);
  change("length",10);
  change("bend",-6);
  assert.equal(get("model").value,"m1");
  assert.deepEqual([...get("model").options].map(o=>o.textContent),["Model 1","Model 3"]);
  assert.equal(get("reveal").disabled,true);
  assert.equal(get("answer"),null);
  assert.equal(host.querySelector(".screen-zone"),null);
  assert.doesNotMatch(get("map").textContent,/in range of|15\.62/);
  get('guess][value="detour"').click();
  const radius = () => +get("board").querySelector(".screen-origin").getAttribute("r");
  const initial = radius();
  get("zoom").click();
  assert.ok(radius() > initial);
  assert.match(get("map").textContent,/still count/);
  assert.equal(host.querySelector(".screen-zone"),null);
  change("model","m3");
  assert.equal(get("reveal").disabled,false);
  get("reveal").click();
  assert.equal(get("answer").dataset.detourAnswer,"detour");
  assert.match(get("answer").textContent,/Correct.*10\.00″.*15\.62″/);
  assert.match(get("result").textContent,/in range of E2, E3.*Model 3 to E2 #1.*To bend.*From bend/);
  assert.ok(get("guess").matches(":disabled"));
  change("model","m1");
  assert.equal(host.querySelectorAll(".screen-zone").length,2);
  get("zoom").click();
  assert.equal(get("zoom").getAttribute("aria-pressed"),"false");
  assert.ok(get("answer"));
  get("reset").click();
  assert.equal(get("answer"),null);
  assert.equal(w.document.activeElement,get("guess"));
  assert.equal(host.querySelector(".screen-zone"),null);
  get("guess").click();
  change("bend",2);
  assert.equal(get("reveal").disabled,true);
  get("guess").click();
  get("reveal").click();
  assert.match(get("answer").textContent,/Recheck/);
  host.querySelector('[data-model-view="formation"]').click();
  assert.equal(get("board"),null);
  assert.equal(get("answer"),null);
  assert.equal(JSON.stringify({own,foes}),before);
});

test("an unsupported opponent invalidates the entire selection and stale answers disappear",t => {
  const {foes,mount,get,change} = setup(t);
  foes[0].models[0].base.shape = "oval";
  mount();
  assert.equal(get("foe").checked,false);
  assert.match(get("foes").textContent,/unresolved/);
  get("guess").click();
  get("reveal").click();
  get("foe").click();
  assert.equal(get("foe").checked,true);
  assert.match(get("quiz").textContent,/round bases/);
  assert.equal(get("answer"),null);
  assert.equal(get("board"),null);
  assert.equal(get("reveal"),null);
  get("foe").click();
  assert.ok(get("board"));
  change("dir",2);
  change("bend",-12);
  assert.match(get("quiz").textContent,/off the board/);
  assert.equal(get("reveal"),null);
  for (const input of get("foes").querySelectorAll("input:checked")) input.click();
  assert.match(get("quiz").textContent,/at least one/);
  mount({reason:"No placement yet."});
  assert.equal(get("drill").textContent,"No placement yet.");
  assert.equal(get("board"),null);
});

for (const game of ["aos","40k"]) test(game+" starts in range and neither route avoids the screen", t => {
  const {mount,foes,get} = setup(t,game);
  foes[1].models[0].pos=[10,8];
  mount();
  assert.match(get("drill").textContent,game==="aos" ? /AoS combat range · 3″/ : /40K engagement range · 2″/);
  get('guess][value="neither"').click();
  get("reveal").click();
  assert.equal(get("answer").dataset.detourAnswer,"neither");
  assert.match(get("result").textContent,game==="aos" ? /retreat/ : /Fall Back/);
});

test("terrain practice before enemy placement reveals contact, then tries a fresh alternative", t => {
  const {w,host,own,get,change} = setup(t);
  const wall = {name:"<img src=x>",x:14,y:9,w:2,h:2};
  w.WHGameModelView.mount(host,own,{open:true,terrain:[wall],screen:()=>({reason:"No opposing unit"})});
  host.querySelector('[data-model-view="detour"]').click();
  assert.equal(get("mode").value,"terrain");
  assert.equal(get("foe"),null);
  change("dir",2);change("length",10);change("bend",-1);
  assert.equal(host.querySelector("img,.detour-buffer,.detour-stop"),null);
  assert.ok(get("map").textContent.includes(wall.name));
  get("guess").click();get("reveal").click();
  assert.equal(get("answer").dataset.detourAnswer,"neither");
  assert.match(get("result").textContent,/Model 1 · T1 at 3.50/);
  assert.ok(host.querySelector(".detour-stop"));
  get("alternative").click();
  assert.equal(get("answer"),null);
  assert.equal(get("reveal").disabled,true);
  get("guess").click();get("reveal").click();
  assert.equal(get("answer").dataset.detourAnswer,"detour");
});

test("changing route checks removes stale answers and excluded overlays", t => {
  const {w,host,own,foes,get,change} = setup(t,"aos");
  const terrain = [{x:15,y:9,w:1,h:1,name:"Wall"}];
  w.WHGameModelView.mount(host,own,{open:true,terrain,screen:()=>({own,foes})});
  host.querySelector('[data-model-view="detour"]').click();
  assert.equal(get("mode").value,"screens");
  assert.equal(host.querySelector(".detour-wall"),null);
  change("mode","both");
  get("guess").click();get("reveal").click();
  assert.ok(host.querySelector(".screen-zone"));
  assert.ok(host.querySelector(".detour-buffer"));
  change("mode","terrain");
  assert.ok(host.querySelector(".detour-wall"));
  assert.equal(host.querySelector(".screen-zone,.screen-enemy,.detour-buffer,[data-detour-answer]"),null);
  assert.equal(get("reveal").disabled,true);
  change("mode","screens");
  assert.equal(host.querySelector(".detour-wall"),null);
});

test("a shorter whole-inch stop must fit the budget and starts a fresh prediction", t => {
  const {get,change,mount,host} = setup(t);
  mount();
  change("mode","budget");
  assert.equal(get("board"),null);
  change("budget",4.5);
  assert.equal(host.querySelector(".screen-enemy"),null);
  assert.equal(get("margin"),null);
  get("guess][value=neither").click();
  get("reveal").click();
  assert.match(get("answer").textContent,/Correct/);
  assert.match(get("margin").textContent,/1.50″ over/);
  assert.match(get("alternative").textContent,/4″ direct/);
  get("alternative").click();
  assert.equal(get("length").value,"4");
  assert.equal(get("budget").value,"4.5");
  assert.equal(get("answer"),null);
  assert.equal(get("reveal").disabled,true);
  get("guess][value=direct").click();
  get("reveal").click();
  assert.match(get("margin").textContent,/0.50″ left/);
  change("budget",5);
  assert.equal(get("answer"),null);
});

for (const game of ["aos","40k"]) test(game+" friendly traffic is optional and uses the selected game", t => {
  const {get,change,mount,own,foes,host} = setup(t,game);
  const unit = {...own,unitName:"Ally <b>abc</b>",unitId:"friendly",
    models:[{...own.models[0],id:"f",pos:[13,10]}]};
  foes[1].models[0].pos = [15,14.2]; // Avoid a disputed exact 3″ enemy screen in AoS.
  mount({own,foes,allies:[unit]});
  assert.equal(get("allies").querySelector("b"),null);
  assert.equal(host.querySelector(".detour-ally"),null);
  change("mode","allies");
  assert.equal(get("board"),null);
  get("friendly").click();
  change("dir",2);
  assert.ok(host.querySelector(".detour-ally"));
  assert.equal(host.querySelector(".detour-stop"),null);
  get("guess").click();get("reveal").click();
  assert.equal(get("answer").dataset.detourAnswer,game === "aos" ? "detour" : "both");
  assert.equal(!!host.querySelector(".detour-stop"),game === "aos");
  get("friendly").click();
  assert.equal(get("answer"),null);
  assert.equal(get("reveal"),null);
  change("mode","screens");
  get("friendly").click();
  assert.ok(host.querySelector(".detour-ally"));
  assert.ok(host.querySelector(".screen-enemy"));
});
