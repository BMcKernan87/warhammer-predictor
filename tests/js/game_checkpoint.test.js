"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), {JSDOM} = require("jsdom");
const {compare,missions} = require("../../web/game_checkpoint.js");
const score = require("../../web/round_score.js").score;
const contest = require("../../web/battle_score.js").evaluate;
const decks = {"40k":require("../../web/missions_40k.json"),aos:require("../../web/missions_aos.json")};

function scenario(game) {
  const own = {game,version:1,side:"B",step:15,unitId:"B",unitName:game === "aos" ? "Brutes" : "Warriors",
    ...(game === "40k" ? {rulesVersion:"40k-11e-autonomous-practice-1",domainVersion:"40k-11e-practice-4"}
      : {rulesVersion:"aos-4e-autonomous-practice-15",domainVersion:"aos-4e-practice-9",allocatedDamage:1}),
    objectives:[{id:"o1",pos:[30,20],name:"Central marker"}],
    models:[19,20,21.25,22.5].map((x,i) => ({id:"m"+i,hp:i === 0 ? 0 : 2,maxHp:2,pos:[x,20],
      base:{shape:"round",widthMm:25.4,heightMm:25.4}}))};
  const make = (label,shift,count) => {
    const snapshot = structuredClone(own);
    for (const m of snapshot.models) if (m.hp) m.pos[0] += shift;
    return {label,row:{snapshot,count,blocked:false}};
  };
  return {scene:{own},objectiveId:"o1",plans:[make("Hold",0,0),make("A",4,1),make("B",5,2)]};
}
function example(game) {
  const aos = game === "aos";
  return {mission:missions[game],round:2,window:aos ? "own-end" : "command",turn:"own",active:true,
    priorTotal:0,priorRound:0,prior:"neutral",secured:"neutral",status:aos ? "assigned" : "eligible",
    otherFriendly:0,enemy:1,perModel:1,ownElsewhere:1,enemyElsewhere:1};
}

for (const game of ["40k","aos"]) {
  const aos = game === "aos", base = example(game);
  test(game+" · one more base changes coverage but only the second takes the marker and raises VP", () => {
    const context = scenario(game), original = structuredClone(context);
    const {rows} = compare(context,base);
    assert.deepEqual(rows.map(r => r.count),[0,1,2]);
    assert.deepEqual(rows.map(r => r.badges),[[],[4],[3,4]]);
    assert.deepEqual(rows.map(r => r.contribution),[0,1,2]);
    assert.deepEqual(rows.map(r => r.forLead),[2,2,2]);
    assert.deepEqual(rows.map(r => r.owner),["enemy","neutral","own"]);
    assert.deepEqual(rows.map(r => r.vp),aos ? [3,3,10] : [0,0,9]);
    assert.deepEqual(context,original);
    // Excluding a base outside range leaves the identical measured count.
    context.plans[2].row.snapshot.models[1].hp = 0;
    assert.deepEqual(compare(context,base).rows,rows);
    assert.deepEqual(compare(context,{...base,enemy:3}).rows.map(r => r.vp),aos ? [3,3,3] : [0,0,0]);
    const noCredit = compare(context,{...base,status:aos ? "elsewhere" : "shocked"}).rows;
    assert.deepEqual(noCredit.map(r => r.contribution),[0,0,0]);
    assert.deepEqual(noCredit.map(r => r.owner),["enemy","enemy","enemy"]);
    assert.deepEqual(noCredit.map(r => r.count),[0,1,2]);
  });

  test(game+" · no inference from future scores, inactive markers, disputed ties, unknown status or incompatible timing", () => {
    const context = scenario(game);
    context.scene.events = [{score:{A:150,B:12},round:3}];
    const check = patch => compare(context,{...base,...patch}).rows;
    assert.deepEqual(compare(context).rows.map(r => [r.count,r.owner,r.vp]),[[0,null,null],[1,null,null],[2,null,null]]);
    assert.deepEqual(check({active:false}).map(r => [r.count,r.contribution,r.vp]),[[0,null,null],[1,null,null],[2,null,null]]);
    for (const prior of ["own","enemy","neutral",null]) {
      const [hold,tie,move] = check({[aos ? "prior" : "secured"]:prior});
      assert.equal(tie.owner,prior);
      if (prior === null) assert.equal(tie.vp,null);
      assert.equal(hold.owner,"enemy"); assert.equal(move.owner,"own");
    }
    for (const patch of [{mission:null},{mission:missions[aos?"40k":"aos"]},{round:0},{round:"2"},
        {round:6},{turn:"enemy"},{turn:null},{window:aos ? "command" : "battle-end"},{ownElsewhere:null},
        {enemyElsewhere:4},{ownElsewhere:1.2},{enemyElsewhere:-1}]) {
      const results = check(patch);
      assert.deepEqual(results.map(r => r.vp),[null,null,null]);
      assert.deepEqual(results.map(r => r.owner),["enemy","neutral","own"]);
    }
    for (const patch of [{status:null},{status:aos ? "eligible" : "assigned"},{perModel:null},{perModel:-1}]) {
      const [hold,tie,move] = check(patch);
      assert.equal(hold.contribution,0); assert.equal(tie.contribution,null);
      assert.equal(move.vp,null); assert.equal(move.count,2);
    }
    for (const patch of [{otherFriendly:null},{enemy:-1},{enemy:NaN}])
      assert.equal(check(patch)[1].owner,null);
    assert.equal(check({perModel:0})[2].contribution,0);
    assert.equal(check({enemy:0,prior:"own",secured:"neutral"})[0].owner,aos ? "own" : "neutral");
  });

  test(game+" · withhold blocked, stale and unsupported endpoints without suppressing valid rows", () => {
    for (const change of [row => { row.blocked = true; },row => { row.count = null; },
      row => { row.snapshot.side = "A"; },row => { row.snapshot.step++; },
      row => { row.snapshot.unitId = "another"; },row => { row.snapshot.objectives[0].pos[0]++; },
      row => { row.snapshot.rulesVersion = "other"; },row => { row.snapshot.models[2].base.shape = "oval"; },
      row => { row.snapshot = null; }]) {
      const context = scenario(game);
      change(context.plans[2].row);
      const result = compare(context,base);
      assert.equal(result.rows[2].vp,null);
      assert.equal(result.rows[2].owner,null);
      assert.ok(result.rows[2].reason);
      assert.equal(result.rows[1].vp,aos ? 3 : 0);
    }
    assert.equal(compare({...scenario(game),objectiveId:"missing"},base),null);
  });

  test(game+" · agreement with the current objective contest and round award helpers", () => {
    const context = scenario(game), deck = decks[game], mission = missions[game];
    for (const round of [1,2,3,4,5]) for (const window of aos || round === 1 || round === 5 ? ["own-end"] : ["command","own-end"])
      for (let ownElsewhere=0;ownElsewhere<=4;ownElsewhere++) for (let enemyElsewhere=0;enemyElsewhere<=4-ownElsewhere;enemyElsewhere++) {
        const facts = {...base,round,window,ownElsewhere,enemyElsewhere};
        for (const r of compare(context,facts).rows) {
          const markers = ["ownHome","enemyHome","centre","expansion","expansion"].map((kind,i) => ({
            kind,id:"o"+i,owner:i === 0 ? r.owner : i <= ownElsewhere ? "own" : i <= ownElsewhere+enemyElsewhere ? "enemy" : "neutral"}));
          const expected = score({...facts,side:"own",game,deck,markers,tactics:0});
          assert.equal(expected.open,false);
          assert.equal(expected.active,true);
          assert.equal(r.vp,expected.points);
        }
      }
    for (const tie of ["neutral","own","enemy"]) for (const r of compare(context,{...base,prior:tie,secured:tie}).rows) {
      const actual = contest({game,round:2,deck,marker:"centre",prior:tie,secured:tie,ownHome:true,enemyHome:true,
        ownOther:0,enemyOther:0,ownOC:r.own,enemyOC:r.enemy,ownMission:mission,enemyMission:mission,
        ownTactics:0,enemyTactics:0,ownPrior:0,enemyPrior:0,ownRound:0,enemyRound:0});
      assert.deepEqual([r.owner,r.vp],[actual.control,actual.own]);
    }
  });

  test(game+" · explicit post-commit example, change one fact, clear and restore no implicit award", t => {
    const {window:w} = new JSDOM("<main></main>",{runScripts:"outside-only"}); t.after(() => w.close());
    for (const name of ["game_interchange","game_models","game_checkpoint","game_checkpoint_view","mission_planner","aos_play"])
      w.eval(fs.readFileSync(path.join(__dirname,"../../web",name+".js"),"utf8"));
    const host = w.document.querySelector("main"), context = scenario(game);
    context.scene.own.objectives[0].name = "<img src=x>";
    context.plans[0].label = "<img src=bad>";
    const q = key => host.querySelector("[data-checkpoint-"+key+"]");
    const change = (key,value) => {
      q(key).value = value;
      q(key).dispatchEvent(new w.Event("change",{bubbles:true}));
    };
    w.WHGameCheckpointView.mount(host,context);
    assert.equal(host.querySelector("img"),null);
    assert.equal(q("reset").disabled,true);
    assert.doesNotMatch(q("results").textContent,/\d+ VP/);
    q("example").click();
    assert.match(q("results").textContent,aos ? /10 VP.*\+7 VP/ : /9 VP.*\+9 VP/);
    assert.match(q("facts").textContent,aos ? /Into the Fire/ : /Inescapable Dominion/);
    assert.equal(host.querySelector("img"),null);
    change("status",aos ? "elsewhere" : "shocked");
    assert.match(q("results").textContent,/Same VP/);
    change("active","no");
    assert.match(q("results").textContent,/Inactive/);
    assert.doesNotMatch(q("results").textContent,/\d+ VP/);
    q("reset").click();
    assert.equal(q("mission").value,"");
    assert.equal(q("enemy").value,"");
    assert.equal(q("reset").disabled,true);
    assert.doesNotMatch(q("results").textContent,/\d+ VP/);
  });
}

test("40K · cap, missing prior VP, wrong Command windows and the final turn switch", () => {
  const context = scenario("40k"), base = example("40k");
  const check = patch => compare(context,{...base,...patch}).rows[2];
  assert.equal(check({priorTotal:13,priorRound:13}).vp,2);
  assert.equal(check({priorTotal:13,priorRound:13}).capped,true);
  assert.equal(check({round:4,priorTotal:42}).vp,3);
  assert.equal(check({round:4,priorTotal:45}).vp,0);
  for (const patch of [{round:1},{round:5},{priorTotal:null},{priorRound:null},{priorTotal:46},
    {priorRound:1},{priorRound:16,priorTotal:17},{priorTotal:32}]) assert.equal(check(patch).vp,null);
  assert.equal(check({round:1,window:"own-end",ownElsewhere:2}).vp,4);
  assert.equal(check({round:5,window:"own-end",ownElsewhere:2}).vp,13);
});

for (const game of ["40k","aos"]) {
  const aos = game === "aos", tie = aos ? "prior" : "secured";
  const {normalizeFacts} = require("../../web/game_checkpoint.js");
  const base = example(game);
  if (aos) {
    delete base.priorTotal;
    delete base.priorRound;
    delete base.secured;
  } else delete base.prior;

  test(game+" · saved assumptions are typed, system-specific and checked against the original living models", () => {
    const source = scenario(game).scene.own;
    const overrides = [{id:"m3",value:0},{id:"m1",value:"excluded"},{id:"m2",value:null}];
    const facts = {...base,overrides};
    const normalized = normalizeFacts(facts,game,source);
    assert.deepEqual(normalized.overrides.map(x => x.id),["m1","m2","m3"]);
    assert.deepEqual(normalizeFacts(JSON.parse(JSON.stringify(normalized)),game),normalized);
    assert.deepEqual(normalizeFacts({},game),{});
    assert.deepEqual(normalizeFacts({active:false,overrides:[]},game),{active:false});
    assert.deepEqual(overrides.map(x => x.id),["m3","m1","m2"]);
    assert.equal(normalizeFacts(facts,aos ? "40k" : "aos"),null);
    assert.equal(normalizeFacts(facts,game,{...source,game:"bad"}),null);
    for (const bad of [null,[],false,{enemy:Infinity},{enemy:1.5},{perModel:-1},{perModel:101},
        {active:"yes"},{mission:"unknown"},{round:6},{rolls:[]},{owner:"own"},{vp:4},
        {ownElsewhere:2,enemyElsewhere:3},{turn:"B"},{status:aos ? "shocked" : "elsewhere"},
        {overrides:null},{overrides:["m2"]},{overrides:[...overrides,overrides[0]]},
        {overrides:[{id:"m1"}]},{overrides:[{id:"m1",value:true}]},{overrides:[{id:"m1",value:1.2}]},
        {overrides:[{id:"m1",value:1,badge:3}]},{overrides:[{id:"<bad>",value:"excluded"}]},
        {overrides:[{id:"m0",value:2}]},{overrides:[{id:"mX",value:1}]},
        {overrides:Array.from({length:aos ? 21 : 6},(_,i) => ({id:"m"+i,value:1}))},
        ...(aos ? [{priorRound:0},{window:"command"},{secured:"own"}] :
          [{prior:"own"},{priorRound:3,priorTotal:2},{priorTotal:16,round:1},{priorTotal:16,priorRound:0,round:1}])])
      assert.equal(normalizeFacts(bad,game,source),null,JSON.stringify(bad));
  });

  test(game+" · changes to specific models affect only plans containing those contributors", () => {
    const context = scenario(game), before = structuredClone(context);
    const check = (...overrides) => compare(context,{...base,overrides}).rows;
    const exclude = {id:"m2",value:"excluded"};
    const [hold,a,b] = check(exclude);
    assert.deepEqual([hold.count,a.count,b.count],[0,1,2]);
    assert.deepEqual([hold.contribution,a.contribution,b.contribution],[0,1,1]);
    assert.deepEqual([hold.owner,a.owner,b.owner],["enemy","neutral","neutral"]);
    assert.equal(b.vp,a.vp);
    assert.deepEqual(b.parts,[{badge:3,value:0,excluded:true},{badge:4,value:1}]);
    assert.equal(b.forLead,undefined);
    const boosted = check(exclude,{id:"m3",value:2});
    assert.equal(boosted[1].owner,"own");
    assert.equal(boosted[1].vp,aos ? 10 : 9);
    assert.deepEqual(boosted[1].controlChange.badges,[4]);
    assert.equal(boosted[1].pointsChange.vp,hold.vp);
    assert.equal(check({id:"m3",value:0})[1].contribution,0);
    const unknown = check({id:"m2",value:null});
    assert.deepEqual(unknown.map(r => r.contribution),[0,1,null]);
    assert.deepEqual(unknown.map(r => r.owner),["enemy","neutral",null]);
    assert.deepEqual(unknown.map(r => r.vp),[hold.vp,a.vp,null]);
    assert.deepEqual(check({id:"m1",value:null}).map(r => r.vp),check().map(r => r.vp));
    assert.deepEqual(compare(context,{...base,status:aos ? "elsewhere" : "shocked",
      overrides:[{id:"m3",value:100}]}).rows.map(r => r.contribution),[0,0,0]);
    assert.deepEqual(context,before);
    context.plans[2].row.snapshot.models.reverse();
    assert.deepEqual(check(exclude)[2],b);
    for (const id of ["unknown","m1"]) {
      const broken = structuredClone(context);
      broken.plans[2].row.snapshot.models[0].id = id;
      assert.equal(compare(broken,base).rows[2].owner,null);
    }
    const unresolved = compare(context,{...base,[tie]:null}).rows[2];
    assert.deepEqual(unresolved.tieCheck,[3]);
    assert.equal(unresolved.controlChange,undefined);
    assert.equal(unresolved.pointsChange,undefined);
  });

  test(game+" · minimum changes to control and VP agree with all subsets of mixed contributors", () => {
    const context = scenario(game);
    const plan = context.plans[2];
    plan.row.snapshot.models[1].pos = [28,20];
    plan.row.count = 3;
    context.plans = [plan];
    for (const values of [[0,0,0],[1,1,1],[1,2,5],[3,3,0],[7,1,5]]) {
      const overrides = values.map((value,i) => ({id:"m"+(i+1),value}));
      for (const previous of ["own","enemy","neutral"]) for (let enemy=0;enemy<=7;enemy++) {
        const facts = {...base,overrides,enemy,[tie]:previous,ownElsewhere:2,enemyElsewhere:1};
        const [row] = compare(context,facts).rows;
        // Measure every subset by hand with the other three markers split 2–1.
        const totals = Array.from({length:8},(_,mask) => {
          const gone = [0,1,2].filter(i => mask & (1 << i));
          const own = values.reduce((sum,x,i) => sum+(gone.includes(i) ? 0 : x),0);
          const owner = own > enemy ? "own" : own < enemy ? "enemy" : previous;
          const vp = (aos ? 6 : 5)+(owner === "enemy" ? 0 : 4);
          return {count:gone.length,owner,vp};
        });
        assert.equal(row.owner,totals[0].owner);
        assert.equal(row.vp,totals[0].vp);
        if (row.owner !== "own") {
          assert.equal(row.gain,(aos ? 10 : 9)-row.vp);
          assert.equal(row.need,enemy-row.own+Number(previous !== "own"));
          continue;
        }
        for (const [change,key] of [[row.controlChange,"owner"],[row.pointsChange,"vp"]]) {
          const first = totals.filter(x => x[key] !== totals[0][key]).sort((a,b) => a.count-b.count)[0];
          assert.equal(change?.badges.length,first?.count);
          if (change) {
            const mask = change.badges.reduce((n,badge) => n | (1 << (badge-2)),0);
            assert.equal(change.vp,totals[mask].vp);
            assert.equal(change.owner,totals[mask].owner);
          }
        }
      }
    }
  });

  test(game+" · post-commit timing, model settings, exclusions, reset and saved facts round trip", t => {
    const {window:w} = new JSDOM("<main></main>",{runScripts:"outside-only"}); t.after(() => w.close());
    for (const name of ["game_interchange","game_models","game_checkpoint","game_checkpoint_view","mission_planner","aos_play"])
      w.eval(fs.readFileSync(path.join(__dirname,"../../web",name+".js"),"utf8"));
    const host = w.document.querySelector("main"), context = scenario(game);
    const q = key => host.querySelector("[data-checkpoint-"+key+"]");
    const change = (key,value) => {
      q(key).value = value;
      q(key).dispatchEvent(new w.Event("input",{bubbles:true}));
    };
    const changes = [];
    const mount = facts => w.WHGameCheckpointView.mount(host,context,facts,f => changes.push(f));
    context.observed = {mission:"<img src=bad>",round:2,turn:"B",phase:aos ? "hero" : "command",kind:"opening"};
    context.scene.events = [{kind:"score",score:{A:99,B:99}}];
    const view = mount();
    assert.equal(host.querySelector("img"),null);
    assert.equal(changes.length,0);
    assert.equal(q('base="1"'),null);
    assert.match(q("observed").textContent,/separate scenario/);
    q("timing").click();
    assert.deepEqual(JSON.parse(JSON.stringify(view.read())),{mission:missions[game],round:2,turn:"own",window:base.window});
    assert.equal(q("results").textContent.includes("99"),false);
    assert.doesNotMatch(q("results").textContent,/\d+ VP/);
    q("example").click();
    change('base="4"',"custom");
    change('value="4"',2);
    change('base="3"',"excluded");
    assert.match(q("impact").textContent,/Without #4 contributing/);
    assert.match(q('row="2"').textContent,/#3 excluded, #4 2/);
    assert.deepEqual(changes.at(-1),view.read());
    const saved = JSON.parse(JSON.stringify(view.read()));
    assert.deepEqual(saved.overrides,[{id:"m2",value:"excluded"},{id:"m3",value:2}]);
    change('value="4"',101);
    assert.equal(view.read(),null);
    assert.equal(changes.at(-1),null);
    const last = changes.length, restored = mount(saved);
    assert.equal(changes.length,last);
    assert.deepEqual(JSON.parse(JSON.stringify(restored.read())),saved);
    assert.equal(q('value="4"').value,"2");
    assert.equal(q('base="3"').value,"excluded");
    assert.equal(q("active").value,"yes");
    change('base="3"',"unknown");
    assert.doesNotMatch(q('row="2"').textContent,/\d+ VP/);
    assert.match(q('row="1"').textContent,/\d+ VP/);
    q("reset").click();
    assert.equal(q('value="4"').value,"");
    assert.deepEqual(Object.keys(restored.read()),[]);
    context.observed.turn = "A";
    mount();
    assert.equal(q("timing"),null);
    context.observed.turn = "B";
    context.observed.kind = "score";
    mount();
    assert.equal(q("timing"),null);
    context.observed.kind = "phase-end";
    mount();
    q("timing").click();
    assert.equal(q("window").value,"own-end");
    context.scene.own.models[3].hp = 0;
    assert.equal(mount(saved).read(),null);
    assert.equal(q("results"),null);
  });
}
