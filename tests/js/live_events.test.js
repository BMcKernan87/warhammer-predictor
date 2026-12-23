// Tabletop scores and saved roster versions must be independent of the generic Matchup board.
"use strict";
const {test} = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom"), fs = require("node:fs"), path = require("node:path");
const src = name => fs.readFileSync(path.join(__dirname, "../../web/" + name), "utf8");
test("switch two same-day games, retain both sides, clocks, versions and placement", async () => {
  const dom = new JSDOM('<div id="pip-tabletop"></div><select id="pip-side"><option>A</option></select>',{url:"https://example.invalid/",runScripts:"outside-only"});
  const w = dom.window, d = w.document, host = d.querySelector("#pip-tabletop"), q = s => host.querySelector(s);
  try {
    for(const file of ["coach_record","tabletop","live_board","score_sheet"]) w.eval(src(file+".js"));
    const R = w.WHRecord, T = w.WHTabletop;
    R.init();
    const subject = {game:"40k",name:"Mine",faction:"Necrons"};
    R.saveArmy({...subject,text:"10 Immortals"});
    const first = R.saveGame({game:"40k",opponent:"Orks",date:R.today()});
    R.saveArmy({...subject,text:"5 Immortals"});
    const second = R.saveGame({game:"40k",opponent:"Orks",date:R.today(),next:true});
    let opponent = "10 Boyz";
    const block = src("index.html").split("function liveBoardContext")[1].split("// List profile")[0];
    w.eval("function liveBoardContext"+block);
    Object.assign(w,{GAME:"40k", $:s=>d.querySelector(s),esc:x=>x,bdIn:()=>true,bdLayout:()=>"x",
      bdGeo:()=>({W:44,H:60}),DEPLOY40K:{x:{obj:[],A:{poly:[]},D:{poly:[]}}},
      state:()=>({fa:"Orks",fb:"Necrons",la:opponent,lb:"3 Wraiths"}),ATTACH:{a:{},b:{}},
      rulesFor:async()=>({}),alliesFor:async()=>[],matchUnits:(_,text)=>({found:[{unit:{name:text},models:5}],missed:[],loose:[]}),
      WHGauntlet:{engine:()=>({units:m=>m.found.map(e=>({...e,name:e.unit.name}))})}});
    const change = (s,x) => {q(s).value=x;q(s).dispatchEvent(new w.Event("change",{bubbles:true}));};
    const wait = () => new Promise(r=>setTimeout(r,0));
    const open = async () => {q("[data-tt-live]").click();await wait();if(q("[data-bind-board]")){q("[data-bind-board]").click();await wait();}};
    T.mount(host,"40k");
    change('[data-tt-set="0.me.p"]', "8");
    q('[data-tt-round="1"]').click();q('[data-tt-turn="opp"]').click();
    await open();
    assert.match(q("[data-tt-board]").textContent,/Necrons v2/);
    change('[data-lv-where="B1"]',"reserve");
    change("[data-tt-event]",first.id);
    change('[data-tt-set="0.me.p"]', "3");
    await open();
    assert.match(q("[data-tt-board]").textContent,/Necrons v1/);
    q("[data-lv-spread]").click();
    assert.deepEqual([...w.WHLive.draft("40k",first.id).units.B1.pos].length,2);
    assert.equal(q('[data-lv-set="B"]').value,"3");
    assert.equal(q('[data-lv-set="turn"]').value,"B");
    change("[data-tt-event]",second.id);
    await open();
    assert.equal(q('[data-lv-set="B"]').value,"8");
    assert.equal(q('[data-lv-set="turn"]').value,"A");
    assert.equal(q('[data-lv-set="round"]').value,"2");
    assert.equal(q('[data-lv-where="B1"]').value,"reserve");
    opponent = "20 Boyz";
    q("[data-tt-live]").click();await wait();
    assert.ok(q("[data-resume-board]"));
    q("[data-resume-board]").click();await wait();
    assert.equal(q('[data-lv-where="B1"]').value,"reserve");
    assert.match(q('[data-lv-pick="A1"]').textContent,/10 Boyz/);
  }finally{ w.close(); }
});
