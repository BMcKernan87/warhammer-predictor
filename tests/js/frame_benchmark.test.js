"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {run,main} = require("../../tools/frame_benchmark.js");
const pairs = require("./fixtures/frame_pairs.js")();
const select = (...challenges) => ({...pairs,cases:pairs.cases.filter(p => p.game === "40k" && challenges.includes(p.challenge))});

test("Paired synthetic scenes exercise both systems without scoring abstentions as successes", () => {
  const report = main(["--synthetic"]);
  assert.equal(report.sample,"synthetic");
  assert.ok(!("motion" in report));
  assert.ok(!("identity" in report));
  assert.deepEqual(report.measuredBurden,{pairedCases:0,manual:null,assisted:null});
  for (const game of ["40k","aos"]) {
    const r = report.byGame[game];
    assert.equal(r.cases,11);
    assert.equal(r.labelled,5);
    assert.equal(r.proposals+r.abstentions,r.cases);
    assert.equal(r.withheld+r.missed,r.abstentions);
    assert.equal(r.corrections.manualEntry,r.missed);
    assert.equal(r.corrections.editOrReject,r.wrongRegion+r.wrongTarget+r.unsafe);
    assert.equal(r.accuracy,r.correct/r.proposals);
    assert.equal(r.coverage,r.proposals/r.cases);
    assert.equal(r.labelledCoverage,(r.proposals-r.unsafe)/r.labelled);
  }
  const groups = report.byChallenge;
  assert.equal(groups.hold.correct,2);
  assert.equal(groups.move.correct,2);
  for (const label of ["camera","cut","duplicate","incomplete","occlusion","unoriented"]) {
    assert.equal(groups[label].proposals,0,label);
    assert.equal(groups[label].accuracy,null);
  }
  assert.equal(groups.unoriented.visualMatches,2);
  // A lone identical replacement exposes a failure mode. Never treat the
  // resulting suggestion as a confirmed identification.
  assert.equal(groups.substitute.unsafe,2);
  assert.equal(groups.substitute.labelledCoverage,null);
  assert.equal(groups.substitute.accuracy,0);
});

test("After a synthetic cut, the evaluator retains a hold and withholds a displaced look-alike in both systems", () => {
  const cases = pairs.cases.filter(row => ["hold","substitute"].includes(row.challenge)).map(row => {
    const away = pairs.cases.find(r => r.game === row.game && r.challenge === "cut").current;
    return {...row,identity:true,between:[row.previous,away,row.current]};
  });
  const report = run({...pairs,cases});
  assert.equal(report.identity.cuts,4);
  assert.equal(report.identity.hints,2);
  assert.equal(report.identity.abstentions,2);
  for (const game of ["40k","aos"]) {
    assert.equal(report.byGame[game].correct,1);
    assert.equal(report.byGame[game].withheld,1);
  }
});

test("Identity checks replace direct hits, keep labels private and score location hints separately", t => {
  const input = structuredClone({...pairs,cases:pairs.cases.filter(p => ["move","hold","substitute"].includes(p.challenge))});
  const middle = [input.cases[0].previous,input.cases[0].current];
  for (const row of input.cases) {
    row.identity = true;
    row.between = middle;
  }
  const first = input.cases[0];
  first.other = [.55,.74];
  first.board = [.06,.08,.95,.92];
  const responses = [null,first.point,null,first.point,[201/240,63/136],first.point];
  let n = 0;
  t.mock.method(require("../../web/game_frame_motion.js"),"recover",() => assert.fail("unexpected recovery"));
  t.mock.method(require("../../web/game_frame_identity.js"),"check",(...args) => {
    assert.equal(args.length,4);
    const [frames,point,board,other] = args, row = input.cases[n];
    assert.deepEqual(point,row.point);
    assert.deepEqual(board,row.board);
    assert.deepEqual(other,row.other ?? null);
    assert.equal(frames.length,4);
    for (const [i,frame] of frames.entries()) {
      assert.deepEqual(Object.keys(frame).sort(),["data","height","width"]);
      assert.equal(Buffer.from(frame.data).toString("base64"),[row.previous,...middle,row.current][i].rgba);
    }
    return {point:responses[n++],cut:n <= 3,reason:"private reason"};
  });
  // Distinguish a visually correct hit in the wrong region from a different unit.
  input.cases[4].expected.box = [.8,.4,.9,.5];
  const report = run(input);
  assert.equal(n,6);
  assert.ok(!("motion" in report));
  assert.deepEqual(report.identity,{attempts:6,cuts:3,hints:4,correct:1,abstentions:2,wrongTarget:1,
    wrongRegion:1,unsafe:1,missed:1,withheld:1});
  assert.deepEqual(report.caseNumbers,{missed:[1],correct:[2],withheld:[3],wrongTarget:[4],wrongRegion:[5],unsafe:[6]});
  assert.equal(report.byGame["40k"].withheld,1);
  assert.equal(report.byGame.aos.unsafe,1);
  assert.doesNotMatch(JSON.stringify(report),/rgba|other|private reason|between|40k-move/);
  n = 0;
  input.cases.push({...first,id:"motion-hit",identity:undefined,other:undefined});
  const mixed = run(input);
  assert.equal(mixed.motion.attempts,0);
  assert.equal(mixed.overall.proposals,5);
  assert.deepEqual(mixed.identity,report.identity);
});

test("Identity mode requires an interval and validates the optional mark against the earlier board", () => {
  const input = select("move"), [row] = input.cases;
  const interval = {...row,identity:true,between:[row.previous,row.current],board:[.06,.08,.95,.92]};
  for (const pair of [
    {...row,identity:true}, {...interval,identity:false}, {...interval,identity:"true"},
    {...interval,identity:undefined,other:[.8,.7]}, {...interval,orientation:null},
    ...[null,[],[1],[.6,NaN],[.6,1.1],[.04,.5],[.6,.97],row.point,
        [row.point[0],row.point[1]+9/row.previous.height]].map(other => ({...interval,other}))
  ]) assert.throws(() => run({...input,cases:[pair]}),/interval|mark|viewpoint/);
});

test("Only failed direct matches try motion and their additional hints keep the same scoring rules", t => {
  const input = structuredClone(select("move","contrast","occlusion"));
  const middle = [input.cases[0].previous,input.cases[0].current];
  for (const row of input.cases) {
    row.between = middle;
    row.board = [.06,.08,.95,.92];
  }
  const recovery = t.mock.method(require("../../web/game_frame_motion.js"),"recover",(...args) => {
    assert.equal(args.length,3);
    const [frames,point,board] = args;
    assert.equal(frames.length,4);
    assert.deepEqual(point,input.cases[1].point);
    assert.deepEqual(board,input.cases[1].board);
    for (const [i,frame] of frames.entries()) {
      assert.deepEqual(Object.keys(frame).sort(),["data","height","width"]);
      if (i===1 || i===2) assert.equal(Buffer.from(frame.data).toString("base64"),middle[i-1].rgba);
    }
    return {point:[115/240,79/136]};
  });
  const report = run(input);
  assert.equal(recovery.mock.callCount(),2);
  assert.deepEqual(report.motion,{attempts:2,additionalHints:2,correct:1,wrongTarget:0,wrongRegion:0,unsafe:1});
  assert.deepEqual(report.caseNumbers,{correct:[1,2],unsafe:[3]});
  assert.equal(report.overall.corrections.editOrReject,1);
  assert.doesNotMatch(JSON.stringify(report),/rgba|between|40k-contrast/);
});

test("An inset changes only region assignment, respecting orientation and withholding outside matches", () => {
  const input = structuredClone({...pairs,cases:pairs.cases.filter(p => p.challenge === "move")});
  for (const row of input.cases) row.expected.region = row.game === "40k" ? "right" : "left";
  assert.equal(run(input).overall.wrongRegion,2);
  for (const row of input.cases) row.board = [.06,.08,.62,.86];
  const {overall,byGame} = run(input);
  assert.equal(overall.visualMatches,2);
  assert.equal(byGame["40k"].correct,1);
  assert.equal(byGame.aos.correct,1);
  for (const row of input.cases) {
    row.expected = null;
    row.board = [.06,.08,.4,.86];
  }
  assert.equal(run(input).overall.visualMatches,2);
  assert.equal(run(input).overall.withheld,2);
  const unknown = structuredClone(select("unoriented"));
  unknown.cases[0].board = [.06,.08,.62,.86];
  assert.deepEqual(run(unknown),run(select("unoriented")));
});

test("Wrong targets, wrong regions, unsafe proposals and manual entries are separate costs", () => {
  const input = structuredClone(select("move","hold","camera","cut","substitute"));
  input.cases[0].expected.region = "left";
  input.cases[1].expected.box = [0.1,0.1,0.2,0.2];
  const {overall:r,caseNumbers} = run(input);
  assert.equal(r.wrongTarget,1);
  assert.equal(r.wrongRegion,1);
  assert.equal(r.missed,1);
  assert.equal(r.unsafe,1);
  assert.equal(r.withheld,1);
  assert.equal(r.coverage,3/5);
  assert.equal(r.accuracy,0);
  assert.deepEqual(r.corrections,{editOrReject:3,manualEntry:1});
  assert.deepEqual(caseNumbers,{wrongRegion:[1],wrongTarget:[2],missed:[3],withheld:[4],unsafe:[5]});
});

test("Offline CLI reads local labels, reports only paired observations and omits private data", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"pip-frames-"));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const file = path.join(dir,"sample.json");
  const input = structuredClone(select("move","hold"));
  const review = {manual:{seconds:18,edits:1},assisted:{seconds:21,edits:2}};
  input.cases[0].review = review;
  input.cases[0].id = "untouched-private-id";
  fs.writeFileSync(file,JSON.stringify(input));
  const report = main(["--labels",file]);
  assert.equal(report.sample,"private");
  assert.deepEqual(report.measuredBurden,{pairedCases:1,...review});
  assert.doesNotMatch(JSON.stringify(report),/untouched-private-id|rgba|\.json/);
  assert.deepEqual(JSON.parse(fs.readFileSync(file,"utf8")),input);
  fs.writeFileSync(file,"private-invalid-json");
  assert.throws(() => main(["--labels",file]),/Expected a local JSON/);
  assert.throws(() => main(["--labels",dir]),/Expected a local JSON/);
  assert.throws(() => main(["--synthetic","--labels",file]),/Use --synthetic/);
});

test("Malformed inputs are rejected instead of deflating the denominator", () => {
  const input = select("move");
  for (const edit of [
    a=>a.version++, a=>a.cases=[], a=>a.cases.push(a.cases[0]),
    a=>a.cases[0].id="bad id", a=>a.cases[0].game="other", a=>a.cases[0].challenge="other",
    a=>a.cases[0].id=[...require("../../web/game_import.js").HELD_OUT][0]+"-frame",
    a=>a.cases[0].point=[0,1.1], a=>a.cases[0].point=[NaN,0], a=>a.cases[0].orientation="north",
    a=>a.cases[0].board=null, a=>a.cases[0].board=[0,0,1], a=>a.cases[0].board=[0,0,1,1.1],
    a=>a.cases[0].board=[.2,0,1,1], a=>a.cases[0].board=[0,0,.4,1],
    a=>a.cases[0].board=[.14,.43,.18,.52], a=>a.cases[0].board=[1,0,0,1],
    a=>delete a.cases[0].expected, a=>a.cases[0].expected.box=[0,0,0,1],
    a=>a.cases[0].expected.region="none", a=>a.cases[0].previous.height=10000,
    a=>a.cases[0].current.rgba="bad", a=>a.cases[0].current.url="external",
    a=>a.cases[0].between=null, a=>a.cases[0].between=[a.cases[0].previous],
    a=>a.cases[0].between=Array(30).fill(a.cases[0].previous),
    a=>a.cases[0].between=[a.cases[0].previous,{...a.cases[0].current,rgba:"bad"}],
    a=>a.cases[0].between=[a.cases[0].previous,{width:240,height:60,rgba:"A".repeat(240*60*4/3*4)}],
    a=>{a.cases[0].between=Array(2).fill(a.cases[0].previous);a.cases[0].orientation=null;},
    a=>a.cases[0].review={manual:{seconds:3,edits:1}},
    a=>a.cases[0].review={manual:{seconds:3,edits:1},assisted:{seconds:-1,edits:2}}
  ]) {
    const copy = structuredClone(input);
    edit(copy);
    assert.throws(() => run(copy),Error,String(edit));
  }
});
