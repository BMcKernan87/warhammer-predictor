// Skill profile (R1b): patterns are named only when their rule is met, familiar
// repeats never count as improvement, open challenges are left out, and attempts
// stay with their own army. Synthetic attempts with a fixed clock.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const P = require("../../web/skill_profile.js"), W = require("../../web/coach_record.js");
const C = require("../../web/game_course.js");
const D = 864e5, t0 = Date.UTC(2026, 11, 1);
let n = 0;
const at = (skill, ok, extra = {}) => ({attemptId: "a" + (++n), id: extra.id || "q" + n, game: "40k", source: "drill", skill, ok,
  seen: "new", at: t0 + n * 3600e3, family: extra.family || "f" + n, army: {id: "nec", v: 1}, ...extra});
const nec = {id: "nec", game: "40k", faction: "Necrons"}, orks = {id: "orks", game: "40k", faction: "Orks"};
const ids = r => r.patterns.map(p => p.id);
const row = (rows, skill) => rows.find(r => r.skill === skill);

test("each pattern needs its rule, and shows it", () => {
  n = 0;
  const rows = P.profile([
    at("Scoring", false), at("Scoring", false), at("Scoring", true, {seen: "familiar"}),
    at("Timing", false, {confidence: 80}), at("Timing", false, {confidence: 90, seen: "retry"}),
    at("Roles", false), at("Roles", true), at("Roles", true),
    at("Delivery", true, {at: t0}), at("Delivery", true, {at: t0 + 1000}), at("Delivery", true, {at: t0 + 2 * D})
  ], {army: nec, skills: ["Resources"]});
  assert.deepEqual(ids(row(rows, "Scoring")), ["repeated"]);
  assert.deepEqual(ids(row(rows, "Timing")), ["repeated", "overconfident", "unfamiliar"]);
  assert.deepEqual(ids(row(rows, "Roles")), ["improving"]);
  assert.deepEqual(ids(row(rows, "Delivery")), ["holding"]);
  assert.deepEqual(ids(row(rows, "Resources")), ["unfamiliar"], "a skill with no answers is unfamiliar, nothing more");
  for (const r of rows) for (const p of r.patterns) assert.ok(p.rule.length > 20 && P.PATTERNS.some(x => x.id === p.id && x.rule === p.rule));
  assert.deepEqual([row(rows, "Scoring").firstNew, row(rows, "Scoring").firstNewRight, row(rows, "Scoring").familiar], [2, 0, 1]);
});

test("familiar repeats and retries never count as improving or holding up", () => {
  n = 0;
  const rows = P.profile([at("Scoring", false, {id: "same"}),
    ...[1, 2, 3, 4].map(i => at("Scoring", true, {id: "same", seen: i % 2 ? "retry" : "familiar", at: t0 + i * D}))], {army: nec});
  assert.ok(!ids(rows[0]).includes("improving") && !ids(rows[0]).includes("holding"));
  assert.ok(ids(rows[0]).includes("unfamiliar"));
});

test("open challenges, other armies and focus drills are left out", () => {
  n = 0;
  const list = [at("Scoring", false), at("Scoring", false, {dispute: {status: "open"}}),
    at("Scoring", false, {army: {id: "orks", v: 1}}), at("Scoring", false, {focus: true}),
    {...at("Scoring", false, {army: null}), source: "course", course: {faction: "Necrons", option: 0}},
    {...at("Scoring", false, {army: null}), source: "course", course: {faction: "Orks", option: 0}}];
  const mine = row(P.profile(list, {army: nec, identify: C.identify}), "Scoring");
  assert.equal(mine.answers, 2, "own drill plus own army exercise");
  assert.deepEqual(ids(mine), ["repeated"]);
  assert.equal(row(P.profile(list, {army: orks, identify: C.identify}), "Scoring").answers, 2);
});

test("table cues and older rules exports are reported, not graded", () => {
  n = 0;
  const a = at("Scoring", true, {bundle: {date: "2026-11-23"}});
  const r = P.profile([a], {army: nec, bundle: {date: "2026-12-11"},
    games: [{tableLesson: {attemptId: a.attemptId, outcome: "missed"}}, {tableLesson: {attemptId: a.attemptId, outcome: "used"}}]})[0];
  assert.deepEqual([r.cuesUsed, r.cuesMissed, r.olderRules], [1, 1, true]);
});

test("focus puts mistakes first, then emphasised skills, and feeds the record's queue", () => {
  n = 0;
  const rows = P.profile([at("Scoring", false), at("Scoring", false), at("Delivery", true)], {army: nec, skills: ["Resources", "Roles"]});
  const f = P.focus(rows, ["Resources", "Roles"], 3);
  assert.deepEqual(f.map(x => x.skill), ["Scoring", "Resources", "Roles"]);
  assert.equal(f[0].why, "Repeated mistake");
  assert.equal(P.focus(rows, [], 3).length, 1, "nothing is invented without evidence or emphasis");
  const m = new Map(), S = W.create({storage: {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k)}});
  S.init();
  const items = [{id: "x", skill: "Delivery", title: "A"}, {id: "y", skill: "Scoring", title: "B"}];
  const r = S.recommend("40k", items, 2, {focus: f});
  assert.equal(r[0].kind, "pattern");
  assert.equal(items[r[0].index].skill, "Scoring");
  assert.match(r[0].reason, /^Repeated mistake · Scoring\. Two or more wrong answers/);
});

test("unknown exposure stays visible without producing new-position evidence or clearing the follow-up", () => {
  const K=require("../../web/curriculum.js");
  const mem=new Map(), S=W.create({storage:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v)}});
  S.init();
  const g=S.saveGame({game:"40k"});S.bookmark(g.id,{did:"Held",skill:"Scoring"});
  for(let i=0;i<3;i++) S.addAttempt({id:"a"+i,at:t0+i*D,game:"40k",source:"drill",skill:"Scoring",ok:true});
  const rows=S.attempts("40k"), profile=P.profile(rows)[0];
  assert.equal(profile.unknown,3);assert.equal(profile.firstNew,0);
  assert.ok(!ids(profile).includes("holding"));
  assert.equal(S.progress("40k").skills[0].unknownOk,3);
  assert.equal(S.progress("40k").skills[0].newN,0);
  assert.equal(S.assignments("40k")[0].done,null);
  assert.equal(K.evidence(K.COURSES["40k"][0],rows).state,"practised");
  assert.equal(K.evidence(K.COURSES["40k"][0],rows.map(a=>({...a,seen:"familiar"}))).types,0);
  assert.ok(ids(P.profile(rows.map(a=>({...a,seen:"new"})))[0]).includes("holding"));
});

test("99: recommendations and evidence follow the training version, historical attempts remain",()=>{
  const a={...orks,current:2,versions:[{v:1,units:[{name:"trukk"}]},{v:2,units:[{name:"boyz"}]}]};
  const data=[at("Delivery",false,{army:{id:a.id,v:1}}),at("Roles",true,{army:{id:a.id,v:2}})];
  assert.equal(P.profile(data,{army:a}).reduce((n,r)=>n+r.answers,0),2);
  assert.deepEqual(P.profile(data,{army:a,version:2}).map(r=>r.skill),["Roles"]);
  const items=[{id:"t",skill:"Delivery",title:"Stage your Trukk"},{id:"b",skill:"Roles",title:"Screen with Boyz"}];
  assert.deepEqual(W.recommend(W.empty(),"40k",items,t0,2,{army:a}).map(r=>r.index),[1]);
});
