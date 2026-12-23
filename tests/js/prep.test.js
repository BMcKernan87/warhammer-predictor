// Opponents and plans (R5): portfolio shape, playbooks written plan-first, the battle
// card, list experiments with a full diff, and the record round trip. Synthetic data.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom");
const PF = require("../../web/portfolio.js"), PR = require("../../web/prep.js"), W = require("../../web/coach_record.js");

function memory() { const m = new Map(); return {getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; }

test("eight distinct opposing plans per system, each with goals, replies and a list", () => {
  for (const g of ["40k", "aos"]) {
    const L = PF.list(g);
    assert.equal(L.length, 8);
    assert.equal(new Set(L.map(p => p.plan)).size, 8);
    assert.equal(new Set(L.map(p => p.faction)).size, 8);
    for (const p of L) {
      assert.ok(p.goals.length >= 3 && p.replies.length >= 3 && p.punishes && p.practise.length);
      // Few-model armies (Knights, Gargants) have six or seven entries.
      assert.ok(PF.lines(p).length >= 6);
      assert.match(p.note, /not a tournament list/);
      const army = PF.asArmy(p, g);
      assert.equal(army.versions[0].text, p.list);
    }
    // Not only your own factions.
    assert.ok(L.every(p => !/Necrons|Orks|Orruk|Soulblight/.test(p.faction)));
  }
});

test("playbook completeness, card text and list diffs", () => {
  const b = {game: "aos", opponent: "Sylvaneth", plan: "Hold two, kill one", firstOpen: "x", secondOpen: "y", firstReply: "a", secondReply: "b"};
  assert.deepEqual(PR.missing(b), ["a failure plan", "verification of the facts"]);
  assert.deepEqual(PR.missing({...b, failure: "f", factsVerified: true}), []);
  const t = PR.cardText({...b, failure: "f", unverified: "u", focus: "Priority", bundle: {date: "2026-12-11"}}, {name: "Big Waaagh", versions: [{v: 3}]});
  assert.match(t, /IF THEY TAKE THE FIRST TURN/);
  assert.match(t, /Big Waaagh v3 · rules data 2026-12-11/);
  assert.match(t, /NOT YET CHECKED: u/);
  const d = PR.diff("10 Boyz\n10 Boyz\n5 Nobz\nWarboss", "10 Boyz\n3 Meganobz\n5 Nobz\nWarboss\n10 Gretchin", "Meganobz, Boyz");
  assert.deepEqual(d.map(x => [x.change, x.line, x.target]), [["removed", "10 Boyz", true], ["added", "3 Meganobz", true], ["added", "10 Gretchin", false]]);
});

test("the record keeps experiments and playbooks through backup, merge and validation", () => {
  const s = W.create({storage: memory(), now: () => 1000}); s.init();
  assert.equal(s.saveExperiment({game: "40k", hypothesis: ""}), null);
  const x = s.saveExperiment({game: "40k", faction: "Orks", hypothesis: "Meganobz hold the centre better", before: "10 Boyz", after: "3 Meganobz", target: "Meganobz", reversal: "Two games losing the centre"});
  assert.ok(s.observe(x.id, "Held the centre to round 3", "supports"));
  assert.equal(s.observe(x.id, "x", "maybe"), false);
  const k = s.saveExperiment({...x, status: "kept"});
  assert.equal(k.observations.length, 1);
  assert.equal(k.status, "kept");
  const p = s.savePlaybook({game: "40k", opponent: "Ranged attrition · T’au Empire", opponentId: "p40-gunline", plan: "Screen and trade up"});
  const p2 = s.savePlaybook({...p, firstOpen: "Hide", failure: "Fall back to home"});
  assert.equal(p2.id, p.id);
  assert.equal(p2.plan, "Screen and trade up");
  const text = s.exportText();
  const t = W.create({storage: memory(), now: () => 2000}); t.init();
  assert.ok(t.importText(text).ok);
  assert.equal(t.experiments("40k")[0].observations[0].result, "supports");
  assert.equal(t.playbooks("40k")[0].failure, "Fall back to home");
  assert.equal(W.validate({...W.empty(), playbooks: {a: {id: "b", game: "40k"}}}).ok, false);
  assert.ok(W.validate({...W.empty(), playbooks: undefined, experiments: undefined}).ok);
  assert.ok(s.removePlaybook(p.id));
  assert.equal(s.playbooks().length, 0);
});

test("the plans page asks for your plan before showing the opponent, then builds a card", () => {
  const {window: w} = new JSDOM('<div id="h"></div>', {url: "https://pip.invalid/", runScripts: "outside-only"});
  for (const f of ["coach_record", "portfolio", "prep"]) w.eval(fs.readFileSync(path.join(__dirname, "../../web", f + ".js"), "utf8"));
  w.WHRecord.init?.();
  const el = w.document.getElementById("h"), q = s => el.querySelector(s);
  let loaded = null;
  const c = {game: "40k", k: "a", opp: "b", ownName: "Orks", setup: {la: "10 Boyz\n3 Meganobz"}, army: null};
  w.WHPrep.render(el, c, {loadArmy: async (side, army) => { loaded = [side, army.faction]; }});
  assert.match(el.textContent, /Ranged attrition/);
  q('[data-prep-load="p40-rush"]').click();
  assert.deepEqual(loaded, ["b", "World Eaters"]);
  q('[data-prep-play="p40-gunline"]').click();
  assert.match(q("[data-pb-form]").textContent, /Write your plan first/);
  assert.doesNotMatch(q("[data-pb-form]").textContent, /punishes/i);
  q('[data-pb="plan"]').value = "Screen the guns and trade up late";
  q("[data-prep-plan]").click();
  assert.match(q("[data-pb-form]").textContent, /Now compare: it tries to/);
  assert.match(q("[data-pb-check]").textContent, /Still missing: both turn-order openings/);
  for (const [k, v] of [["firstOpen", "Hide"], ["secondOpen", "Screen"], ["firstReply", "Shoot"], ["secondReply", "Advance"], ["failure", "Hold home"], ["unverified", "Their wargear"]]) q(`[data-pb="${k}"]`).value = v;
  q("[data-prep-savepb]").click();
  assert.match(q("[data-pb-check]").textContent, /Draft.*verification/);
  q('[data-pb="unverified"]').value = "";
  q('[data-pb="factsVerified"]').checked = true;
  q("[data-prep-savepb]").click();
  assert.match(q("[data-pb-check]").textContent, /Ready/);
  q(`[data-prep-card="${w.WHRecord.playbooks("40k")[0].id}"]`).click();
  assert.match(q("[data-prep-cardview] pre").textContent, /IF YOU GO SECOND: Screen/);
  // Experiment with a change outside the target.
  q("[data-prep-cancel]").click();
  q('[data-exp="hypothesis"]').value = "Meganobz hold the centre";
  q('[data-exp="target"]').value = "Meganobz";
  q('[data-exp="before"]').value = "10 Boyz\n5 Nobz";
  q("[data-exp-save]").click();
  assert.match(el.textContent, /\+ 3 Meganobz/);
  assert.match(el.textContent, /− 5 Nobz \(outside the target\)/);
  assert.match(el.textContent, /1 change is outside the target package/);
});

test("a battle card names the army and version it was written for, not the army selected now", () => {
  const S = W.create({storage: memory()}); S.init();
  const old = global.WHRecord; global.WHRecord = S;
  try {
    const nec = S.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "10 Necron Warriors\nOverlord"});
    const pb = S.savePlaybook({game: "40k", opponent: "Rush plan", plan: "Hold home", army: {id: nec.id, v: 1}});
    S.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "20 Necron Warriors\nOverlord"});
    S.saveArmy({game: "40k", faction: "Orks", name: "My Orks", text: "10 Boyz\nWarboss"});
    assert.equal(S.active("40k").name, "My Orks");
    const line = b => PR.cardText(b, PR.planArmy(b)).split("\n")[1];
    assert.match(line(S.playbooks("40k")[0]), /^My Necrons v1 · /);
    assert.match(line({...pb, army: null}), /^army not recorded · /);
    assert.match(line({...pb, army: {id: "army-gone", v: 1}}), /^army no longer saved · /);
  } finally { global.WHRecord = old; }
});

test("91 · prepare from either saved version and carry the selected roster to the battle card", () => {
  const dom = new JSDOM('<div id="h"></div>', {url: "https://pip.invalid/", runScripts: "outside-only"});
  const w=dom.window;
  try {
    for(const f of ["coach_record","portfolio","prep_session","prep"]) w.eval(fs.readFileSync(path.join(__dirname,"../../web",f+".js"),"utf8"));
    w.WHRecord.init();
    const el=w.document.getElementById("h"),q=s=>el.querySelector(s);
    const c={game:"40k",k:"a",opp:"b",setup:{fb:"Necrons",lb:"10 Warriors\n5 Immortals",db:"Awakened Dynasty"}};
    function save(){
      w.WHPrep.render(el,c);
      q("[data-opp-name]").value="League";
      q("[data-opp-save]").click();
    }
    save(); c.setup.db="Canoptek Court"; save();
    assert.equal(el.querySelectorAll("[data-opp-prep]").length,2);
    for(const o of w.WHRecord.opponents("40k")){
      q('[data-opp-prep="'+o.id+'"]').click();
      assert.equal(q('[data-ps="opponentId"]').value,o.id);
      for(let i=0;i<7;i++){
        if(i===2)q("[data-ps-key]").checked=true;
        q("[data-ps-next]").click();
      }
      q('[data-ps="plan"]').value="Hold two";
      q("[data-ps-finish]").click();
      assert.ok(q("[data-prep-cardview]").textContent.includes(o.detachments));
      assert.match(q("[data-prep-cardview]").textContent,/KEY UNITS: Warriors/);
      assert.ok(w.WHRecord.playbooks("40k").some(p=>p.opponentVersion===o.id));
    }
  } finally { dom.window.close(); }
});
