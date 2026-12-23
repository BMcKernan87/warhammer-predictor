"use strict";
const {test} = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const W = require("../../web/coach_record.js"), T = require("../../web/today.js");
const sheet = require("../../web/score_sheet.js");
function store() {
  let t = Date.UTC(2026,11,22,12);
  const map = new Map();
  const R = W.create({storage: {getItem:k=>map.get(k) ?? null, setItem:(k,v)=>map.set(k,v)}, now:()=>t+=1000});
  R.init();
  return R;
}
test("review can add a past result, search and correct a game beyond the recent three", () => {
  const S = store(), game = "40k";
  Object.assign(global,{WHRecord:S, WHScoreSheet:sheet, WHPractice:{cases:()=>[]}, WHPostgame:require("../../web/postgame.js")});
  try {
    const dom = new JSDOM('<div id="h"></div>'), el = dom.window.document.querySelector("#h");
    const q = s=>el.querySelector(s);
    const submit = f=>f.dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true}));
    const search = v=>{ const x=q("[data-review-search]");x.value=v;x.dispatchEvent(new dom.window.Event("input")); };
    const army = S.saveArmy({game, faction:"Necrons", text:"10 Immortals"});
    S.saveArmy({game, faction:"Necrons", text:"10 Immortals",detachments:"Awakened Dynasty"});
    S.setActive(game,army.id,1);
    T.renderReview(el,{game,setup:{fa:"Necrons",la:"10 Immortals"}});
    assert.equal(q("[data-review-log]").elements.roster.value,"-1","ambiguous setup keeps the game unassigned");
    T.renderReview(el,{game});
    const f = q("[data-review-log]");
    f.elements.date.value="2026-12-21"; f.elements.opponent.value="Orks"; f.elements.result.value="loss";
    submit(f);
    const g = S.games(game)[0];
    assert.equal(g.date,"2026-12-21");assert.equal(g.army.id, army.id);
    assert.equal(g.army.v,1,"opening Review preserves an earlier selected version");
    assert.equal(S.openGame(game),null);
    for(let i=0;i<4;i++) S.saveGame({game,date:"2026-12-22",opponent:"test"+i,army:null});
    T.renderReview(el,{game});
    for(const term of ["2026-12-21","Orks","Immortals","Necrons v1"]) {
      search(term);
      assert.equal(el.querySelectorAll("[data-review-id]").length,1);
    }
    q("[data-review-id]").click();
    let result=q("[data-today-result]");
    assert.equal(result.dataset.todayResult,g.id);
    result.elements.result.value="win"; submit(result);
    assert.equal(S.matchup(g.id).game.result,"win");assert.equal(S.games(game).length,5);
    for (const [path,n] of [["0.me.p",0],["0.opp.p",10]]) {
      const x=q('[data-sheet="'+path+'"]');x.value=n;x.dispatchEvent(new dom.window.Event("change",{bubbles:true}));
    }
    assert.match(q("[data-today-loss]").textContent,/−10 a game/);
    const mark=q("[data-today-mark]");
    mark.elements.did.value="Held home"; submit(mark);
    assert.equal(S.assignments(game).length,1);
    assert.match(q("[data-review-detail]").textContent,/1 pending follow-ups/);
    assert.match(q("[data-review-id]").textContent,/win/);
    assert.ok(q("[data-postgame-form]"));
    q("[data-review-pending]").click();
    assert.equal(el.querySelectorAll("[data-review-id]").length,1);
  } finally {for (const key of ["WHRecord","WHScoreSheet","WHPractice","WHPostgame"]) delete global[key];}
});
