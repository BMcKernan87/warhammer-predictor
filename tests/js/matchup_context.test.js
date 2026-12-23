// Matchup context (M5, 2026-12-18): one game record links the playbook, army version and mission, and
// Today, the table view, Prepare and the postgame review all read it. Synthetic data only.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const W = require("../../web/coach_record.js");
const mem = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; };
function setup() {
  const s = W.create({storage: mem()}); s.init();
  const nec = s.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "10 Immortals"});
  const pb = s.savePlaybook({game: "40k", opponent: "Orks", plan: "Hold two, kill the Trukks", mission: "Take and Hold", army: {id: nec.id, v: 1}, failure: "Wraiths take the centre"});
  s.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "10 Immortals\n3 Lokhust Heavy Destroyers"}); // v2
  return {s, nec, pb};
}

test("a game linked to a playbook takes its opponent, mission and army version", () => {
  const {s, nec, pb} = setup();
  const g = s.saveGame({game: "40k", date: s.today(), next: true, playbookId: pb.id});
  assert.deepEqual([g.playbookId, g.opponent, g.mission, g.army.id, g.army.v], [pb.id, "Orks", "Take and Hold", nec.id, 1]);
  const mu = s.matchup(g.id);
  assert.equal(mu.playbook.plan, "Hold two, kill the Trukks");
  assert.equal(mu.army.text, "10 Immortals");
  assert.match(mu.notes.join(" "), /Played with My Necrons v1; your latest is v2/);
  assert.equal(s.openGame("40k").id, g.id);
  assert.deepEqual(s.gamesFor(pb.id).map(x => x.id), [g.id]);
  // the link survives a backup round trip
  const t = W.create({storage: mem()}); t.init();
  assert.equal(t.importText(s.exportText()).ok, true);
  assert.equal(t.matchup(g.id).playbook.id, pb.id);
});

test("links are checked: other system refused, other army refused once the game started, deletion reported", () => {
  const {s, pb} = setup();
  const aos = s.savePlaybook({game: "aos", opponent: "Seraphon", plan: "Screen"});
  const g = s.saveGame({game: "40k", date: s.today(), opponent: "Orks", next: true});
  assert.equal(s.linkPlaybook(g.id, aos.id), null);
  const orks = s.saveArmy({game: "40k", faction: "Orks", name: "My Orks", text: "20 Boyz"});
  const opb = s.savePlaybook({game: "40k", opponent: "Necrons", plan: "Rush", army: {id: orks.id, v: 1}});
  s.setActive("40k", s.armies("40k").find(a => a.faction === "Necrons").id);
  const g2 = s.saveGame({game: "40k", date: s.today(), opponent: "Orks", next: true});
  s.bookmark(g2.id, {round: "1", phase: "Movement", did: "Moved up", skill: "Scoring"});
  assert.equal(s.linkPlaybook(g2.id, opb.id), null, "a started game keeps its army");
  assert.ok(s.linkPlaybook(g2.id, pb.id));
  assert.equal(s.openGame("40k"), null, "a started game is not open");
  s.removePlaybook(pb.id);
  assert.match(s.matchup(g2.id).notes.join(" "), /playbook for this game was deleted/);
  assert.ok(s.linkPlaybook(g2.id, ""), "unlink");
  assert.equal(s.matchup(g2.id).game.playbookId, undefined);
});

test("table view and postgame read the linked playbook", () => {
  const {s, pb} = setup();
  s.savePlaybook({game: "40k", opponent: "Orks", plan: "Newer plan for another day"});
  const g = s.saveGame({game: "40k", date: s.today(), next: true, playbookId: pb.id});
  global.WHRecord = s; global.WHPrep = require("../../web/prep.js");
  try {
    const T = require("../../web/tabletop.js");
    assert.equal(T.playbookFor(s, "40k", T.todaysGame(s, "40k")).pb.id, pb.id, "linked beats newest");
    const dom = new JSDOM('<div id="h"></div>'), host = dom.window.document.getElementById("h");
    T.mount(host, "40k");
    assert.match(host.textContent, /This game.*Into Orks · Take and Hold · My Necrons v1/);
    assert.match(host.querySelector("pre").textContent, /vs Orks/);
    const PG = require("../../web/postgame.js");
    s.bookmark(g.id, {round: "2", phase: "Shooting", did: "Shot the Trukk", skill: "Scoring"});
    const html = PG.html(s.games("40k").find(x => x.id === g.id), [], new Set());
    assert.match(html, /Your plan going in/); assert.match(html, /Hold two, kill the Trukks/); assert.match(html, /Wraiths take the centre/);
  } finally { delete global.WHRecord; delete global.WHPrep; }
});

test("Today links a playbook to the planned game and shows it after the game", () => {
  const dom = new JSDOM('<!doctype html><div id="s"></div>', {url: "https://example.test/"});
  const g0 = globalThis;
  Object.assign(g0, {window: dom.window, document: dom.window.document});
  const {s, pb} = setup();
  g0.WHRecord = s;
  try {
    delete require.cache[require.resolve("../../web/today.js")];
    const TD = require("../../web/today.js"), el = dom.window.document.getElementById("s");
    const g = s.saveGame({game: "40k", date: s.today(), opponent: "Orks", next: true});
    TD.renderTable(el, "40k");
    const sel = el.querySelector(`[data-today-pb="${g.id}"]`);
    assert.ok(sel, "a playbook picker on the planned game");
    sel.value = pb.id; sel.dispatchEvent(new dom.window.Event("change", {bubbles: true}));
    assert.equal(s.games("40k")[0].playbookId, pb.id);
    assert.match(el.querySelector("[data-today-matchup]").textContent, /Plan · Hold two, kill the Trukks/);
    assert.match(el.querySelector("[data-today-status]").textContent, /Playbook linked/);
    // the review shows what the game was played with
    s.saveGame({...s.games("40k")[0], result: "win"});
    TD.renderTable(el, "40k");
    assert.ok([...el.querySelectorAll("[data-today-matchup]")].some(x => /My Necrons v1/.test(x.textContent)));
  } finally { delete g0.WHRecord; delete g0.window; delete g0.document; }
});

test("Prepare's battle card links the playbook to the next game", () => {
  const fs = require("node:fs"), path = require("node:path");
  const {window: w} = new JSDOM('<div id="h"></div>', {url: "https://pip.invalid/", runScripts: "outside-only"});
  for (const f of ["coach_record", "portfolio", "prep"]) w.eval(fs.readFileSync(path.join(__dirname, "../../web", f + ".js"), "utf8"));
  w.WHRecord.init?.();
  const S = w.WHRecord, el = w.document.getElementById("h"), q = x => el.querySelector(x);
  const pb = S.savePlaybook({game: "40k", opponent: "Orks", plan: "Hold two"});
  w.WHPrep.render(el, {game: "40k", k: "a", opp: "b", ownName: "Necrons", setup: {}, army: null}, {});
  q(`[data-prep-card="${pb.id}"]`).click();
  assert.match(q("[data-prep-gamelink]").textContent, /Plan your next game in Today/);
  q("[data-prep-cancel]").click();
  const g = S.saveGame({game: "40k", date: S.today(), opponent: "Orks", next: true});
  q(`[data-prep-card="${pb.id}"]`).click();
  q(`[data-prep-usegame="${pb.id}"]`).click();
  assert.equal(S.games("40k").find(x => x.id === g.id).playbookId, pb.id);
  assert.match(q("[data-prep-gamelink]").textContent, /Linked to your next game/);
  assert.match(q("[data-prep-msg]").textContent, /Linked to your game on/);
});

test("review keeps the original game plan through edits, removal and backup", () => {
  const {s, pb} = setup(), PG = require("../../web/postgame.js");
  global.WHRecord = s;
  try {
    const a = s.savePlaybook({...pb, firstOpen:"Hold home",firstReply:"Contest right",secondOpen:"Screen",secondReply:"Charge",endgame:"Flank"});
    const g = s.saveGame({game:"40k",date:s.today(),next:true,playbookId:a.id});
    s.saveSheet(g.id, {rounds:[{me:{p:0}}]});
    const b = s.savePlaybook({...a,plan:"New plan"});
    const html = PG.planHTML(g);
    assert.match(html, /Your plan going in.*Take and Hold.*Hold two, kill the Trukks.*Hold home.*Contest right.*Screen.*Charge.*Flank.*Current playbook.*New plan/);
    const second = s.saveGame({game:"40k",date:s.today(),playbookId:b.id});
    s.saveGame({...second,result:"draw"});
    assert.equal(s.matchup(second.id).playbook.plan,"New plan");
    s.removePlaybook(b.id);
    s.saveGame({...g,result:"win"});
    assert.match(PG.html(s.matchup(g.id).game,[],new Set()), /Hold two, kill the Trukks/);
    assert.doesNotMatch(PG.planHTML(g), /New plan/);
    const t = W.create({storage:mem()}); t.init(); t.importText(s.exportText());
    assert.equal(t.matchup(g.id).playbook.plan,a.plan);
    assert.match(PG.planHTML({id:"legacy",result:"loss"}),/No original plan snapshot/);
  } finally {delete global.WHRecord;}
});

test("Two saves inside a single clock tick still produce distinct playbook revisions",()=>{
  const s=W.create({storage:mem(),now:()=>1000}); s.init();
  const before=s.savePlaybook({game:"40k",opponent:"Orks",plan:"Hold"});
  const after=s.savePlaybook({...before,plan:"Move"});
  assert.ok(after.updated>before.updated);
});
