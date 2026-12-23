// Practice this matchup (M7, 2026-12-18): the session for one planned game, its reasons, the setup check,
// answers kept with the game and the summary at the table. Synthetic data only.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const W = require("../../web/coach_record.js"), MP = require("../../web/matchup_practice.js");
const mem = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; };
const SK = ["Scoring", "Roles", "Resources", "Delivery", "Counterplay", "Timing", "Precision", "Reserves", "Endgame"];
const items = SK.flatMap(s => [0, 1].map(i => ({id: s + i, skill: s, title: s + " case " + i})));
function setup() {
  let t = Date.UTC(2026, 11, 18, 12);
  const s = W.create({storage: mem(), now: () => (t += 1000)}); s.init();
  const nec = s.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "10 Immortals"});
  const pb = s.savePlaybook({game: "40k", opponent: "Gunline", opponentId: "p40-gunline", plan: "Screen and trade", army: {id: nec.id, v: 1}, focus: "Timing"});
  const g = s.saveGame({game: "40k", date: "2026-12-20", next: true, playbookId: pb.id});
  return {s, nec, pb, g};
}

test("the session puts your matchup misses and follow-ups first, then the playbook, the opponent and your emphasis", () => {
  const {s, nec, g} = setup();
  // an earlier game with this army left a follow-up
  const old = s.saveGame({game: "40k", date: "2026-12-10", opponent: "Orks"});
  s.bookmark(old.id, {round: "2", phase: "Movement", did: "Left home open", skill: "Endgame"});
  // a miss in earlier practice for this game
  s.addAttempt({game: "40k", id: "Precision0", source: "drill", skill: "Precision", ok: false, matchup: g.id}, {army: {id: nec.id, v: 1}, title: "Precision case 0"});
  const {picks} = MP.plan(s, g.id, items);
  assert.equal(picks.length, MP.LIMIT);
  const skills = picks.map(p => p.q.skill);
  assert.deepEqual(skills.slice(0, 3), ["Precision", "Endgame", "Timing"]);
  assert.equal(picks[0].q.id, "Precision1", "a new position for the missed skill");
  assert.match(picks[0].reason, /You missed “Precision case 0” in practice for this game/);
  assert.match(picks[1].reason, /Follow-up from your game on 2026-12-10/);
  assert.match(picks[2].reason, /playbook's practice focus/);
  // the gunline plan's practise skills come next, then the Necron emphasis
  const PF = require("../../web/portfolio.js"), gun = PF.byId("p40-gunline");
  const expectNext = gun.practise.filter(x => SK.includes(x) && !["Precision", "Endgame", "Timing"].includes(x));
  assert.deepEqual(skills.slice(3, 3 + expectNext.length), expectNext.slice(0, 3));
  assert.equal(new Set(skills).size, skills.length, "one skill each");
  assert.equal(picks[0].area, "Threat assessment");
});

test("setup check: your pinned version and the opponent", () => {
  const {s, g} = setup();
  s.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "10 Immortals\n5 Lychguard"}); // v2, not this game's
  const mu = s.matchup(g.id);
  let r = MP.readiness(mu, {k: "a", opp: "b", setup: {fa: "Necrons", la: "10 Immortals\n5 Lychguard", fb: "Orks"}});
  assert.equal(r.ok, false);
  assert.match(r.why.join(" "), /not My Necrons v1/);
  assert.match(r.why.join(" "), /opponent in setup is Orks/);
  r = MP.readiness(mu, {k: "a", opp: "b", setup: {fa: "Necrons", la: "10 Immortals", fb: r.opponentPlan.faction, lb:r.opponentPlan.list, db:r.opponentPlan.detachment}});
  assert.equal(r.ok, true);
});

test("answers from the session are kept with the game and summarised at the table", () => {
  const {s, g} = setup();
  global.WHRecord = s; global.WHMatchupPractice = MP;
  try {
    const P = require("../../web/practice.js");
    const {picks} = MP.plan(s, g.id, items);
    MP.activate("40k", g.id, picks.map(p => p.q.id));
    P.record({game: "40k", id: picks[0].q.id, source: "drill", skill: picks[0].q.skill, ok: false, title: picks[0].q.title});
    P.record({game: "40k", id: picks[1].q.id, source: "drill", skill: picks[1].q.skill, ok: true, title: picks[1].q.title});
    P.record({game: "40k", id: "not-in-session", source: "drill", skill: "Roles", ok: true}); // not from the session
    MP.clear();
    const tagged = s.attempts("40k").filter(a => a.matchup === g.id);
    assert.equal(tagged.length, 2);
    const sum = MP.summary(s, g.id);
    assert.deepEqual([sum.n, sum.ok, sum.missed.map(m => m.skill)], [2, 1, [picks[0].q.skill]]);
    assert.match(MP.summaryText(sum), /1 of 2 answers right. Still to settle: /);
    // the next session leads with what you missed
    assert.equal(MP.plan(s, g.id, items).picks[0].q.skill, picks[0].q.skill);
    global.WHPrep = require("../../web/prep.js");
    const T = require("../../web/tabletop.js");
    s.saveGame({...s.games("40k").find(x => x.id === g.id), date: s.today()});
    const dom = new JSDOM('<div id="h"></div>'), host = dom.window.document.getElementById("h");
    T.mount(host, "40k");
    assert.match(host.textContent, /From your practice.*1 of 2 answers right/);
  } finally { MP.clear(); delete global.WHRecord; delete global.WHMatchupPractice; delete global.WHPrep; }
});

test("the session card starts a decision and loads your pinned version", async () => {
  const {s, g, nec} = setup();
  s.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "10 Immortals\n5 Lychguard"}); // v2
  const dom = new JSDOM('<div id="h"></div>'), host = dom.window.document.getElementById("h");
  const calls = [];
  const c = {game: "40k", k: "a", opp: "b", setup: {fa: "Necrons", la: "something else", fb: "Orks"}};
  const picks = MP.mount(host, s, g.id, items, c, {start: id => calls.push(["start", id]), loadArmy: async (side, a) => calls.push(["load", side, a.versions.map(v => v.v), a.faction])});
  assert.match(host.querySelector("h3").textContent, /Practice this matchup · into Gunline · My Necrons v1/);
  assert.match(host.querySelector("[data-mp-ready]").textContent, /not My Necrons v1/);
  host.querySelector("[data-mp-load-own]").click();
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(calls.pop(), ["load", "a", [1], "Necrons"]);
  host.querySelector("[data-mp-load-opp]").click();
  await new Promise(r => setTimeout(r, 0));
  assert.equal(calls.pop()[1], "b");
  host.querySelector("[data-mp-start]").click();
  assert.deepEqual(calls.pop(), ["start", picks[0].q.id]);
  assert.equal(MP.tagFor("40k", picks[0].q.id), null, "wrong roster stays general practice");
  const gun = require("../../web/portfolio.js").byId("p40-gunline");
  Object.assign(c.setup,{la:"10 Immortals",fb:gun.faction, lb:gun.list,db:gun.detachment});
  host.querySelector("[data-mp-start]").click();
  assert.equal(MP.tagFor("40k", picks[0].q.id), g.id);
  c.setup.lb="";
  assert.equal(MP.tagFor("40k", picks[0].q.id), null, "a stale session cannot credit this game");
  assert.equal(MP.tagFor("aos", picks[0].q.id), null);
  MP.clear();
  assert.equal(nec.game, "40k");
});

test("Today offers Practice this matchup on the planned game and opens the session", () => {
  const dom = new JSDOM('<!doctype html><div id="s"></div>', {url: "https://example.test/"});
  const g0 = globalThis, keep = {};
  for (const k of ["window", "document", "WHRecord", "WHPractice", "WHMatchupPractice"]) keep[k] = g0[k];
  Object.assign(g0, {window: dom.window, document: dom.window.document});
  const {s, g} = setup();
  s.saveGame({...s.games("40k")[0], date: s.today()});
  g0.WHRecord = Object.assign(s, {lib: W}); g0.WHMatchupPractice = MP;
  try {
    delete require.cache[require.resolve("../../web/practice.js")]; delete require.cache[require.resolve("../../web/today.js")];
    g0.WHPractice = require("../../web/practice.js");
    const TD = require("../../web/today.js"), el = dom.window.document.getElementById("s"), calls = [];
    const c = {game: "40k", side: "A", k: "a", opp: "b", deck: require("../../web/missions_40k.json"), ownName: "Necrons", enemyName: "Orks",
      setup: {fa: "Necrons", fb: "Orks", la: "10 Immortals", lb: "20 Boyz", da: "", db: "", ma: "Take and Hold", mb: "Take and Hold"},
      own: [{name: "Immortals"}], enemy: [{name: "Boyz"}]};
    TD.render(el, c, {start: id => calls.push(id), loadArmy: () => {}, open: () => {}});
    const b = el.querySelector(`[data-today-mp="${g.id}"]`);
    assert.ok(b, "button on the next game");
    b.dispatchEvent(new dom.window.MouseEvent("click", {bubbles: true}));
    const card = el.querySelector(`[data-mp="${g.id}"]`);
    assert.ok(card, "session card");
    assert.ok(card.querySelectorAll("[data-mp-start]").length >= 1);
    card.querySelector("[data-mp-start]").dispatchEvent(new dom.window.MouseEvent("click", {bubbles: true}));
    assert.equal(calls.length, 1, "starts exactly once (Today does not handle the click too)");
    assert.equal(MP.tagFor("40k", calls[0]), null, "this game requires the gunline roster");
  } finally { MP.clear(); Object.assign(g0, keep); for (const k of Object.keys(keep)) if (keep[k] === undefined) delete g0[k]; }
});

test("game credit follows the faction pair, pinned roster, detachment and mission", () => {
  const mu={game:{game:"40k"},army:{faction:"Necrons",v:1,text:"10 Immortals",detachments:"Awakened Dynasty"},
    opponent:"Orks",mission:"Battlefield Dominance"};
  const setup={fa:"Necrons",fb:"Orks",la:"10 Immortals",lb:"20 Boyz",da:"Awakened Dynasty",ma:"Take and Hold",mb:"Take and Hold"};
  const check = changes => MP.readiness(mu,{game:"40k",setup:{...setup,...changes},deck:require("../../web/missions_40k.json")});
  for(const change of [{fa:"Orks"},{fb:""},{lb:""},{la:"5 Immortals"},{da:"Annihilation Legion"},{ma:"Purge the Foe"}]) {
    assert.equal(check(change).ok,false); assert.ok(check(change).why.length);
  }
  assert.equal(check({}).ok,true);
  const aos={game:{game:"aos"},army:{faction:"Ironjawz",text:"10 Ardboyz"},opponent:"Kruleboyz",mission:"Into the Fire"};
  const prepare = lay => MP.readiness(aos,{game:"aos",k:"b",opp:"a",setup:{fb:"Ironjawz",lb:"10 Ardboyz",fa:"Kruleboyz",la:"10 Gutrippaz",lay}});
  assert.equal(prepare("Into the Fire").ok,true); assert.equal(prepare("Other").ok,false);
});
