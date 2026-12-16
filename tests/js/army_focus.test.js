// Army focus (R1a): emphasis per saved army, roster changes between versions,
// plans made for older versions, and Today's controls. Synthetic lists only.
"use strict";
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const dom = new JSDOM('<!doctype html><div id="s"></div>', {url: "https://example.test/"});
const g = globalThis;
g.window = dom.window; g.document = dom.window.document; g.Event = dom.window.Event;
g.addEventListener = dom.window.addEventListener.bind(dom.window); g.dispatchEvent = dom.window.dispatchEvent.bind(dom.window);
const W = require("../../web/coach_record.js");
const A = require("../../web/army_focus.js");
const mem = () => { const m = new Map(); return {getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; };
const S = g.WHRecord = Object.assign(W.create({storage: mem()}), {lib: W}); S.init();
g.WHPractice = require("../../web/practice.js");
g.WHArmyFocus = A;
const T = require("../../web/today.js");
const PR = require("../../web/prep.js");

// Defaults only use skills the system's practice offers.
for (const [k, d] of Object.entries(A.DEFAULTS)) {
  assert.equal(A.key(d.game, d.faction), k);
  assert.ok(d.skills.length >= 3 && d.skills.every(s => A.SKILLS[d.game].includes(s)), k);
}
assert.equal(A.key("40k", "Orruk Warclans"), null, "an AoS army is not a 40K army");
assert.deepEqual(A.emphasis(null), {skills: [], own: false, why: ""});

const nec = S.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", detachments: "Awakened Dynasty", text: "10 Necron Warriors\n5 Immortals\nOverlord"});
const pb = S.savePlaybook({game: "40k", opponent: "Rush plan", plan: "Hold home", army: {id: nec.id, v: 1}});
S.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", detachments: "Awakened Dynasty", text: "10 Necron Warriors\n10 Immortals\nOverlord\nC'tan Shard of the Nightbringer"});
let army = S.active("40k");
const ch = A.changes(army);
assert.deepEqual([ch.from, ch.to, ch.added, ch.removed, ch.detachments], [1, 2, ["10 Immortals", "C'tan Shard of the Nightbringer"], ["5 Immortals"], null]);
assert.equal(A.changes({versions: [army.versions[0]]}), null, "one version has nothing to compare");
assert.deepEqual(A.olderPlans(army, S.playbooks("40k")).map(b => b.id), [pb.id]);
assert.deepEqual(A.emphasis(army, S.record().profile).skills, A.DEFAULTS.necrons.skills);

// Today shows the focus, emphasis, the roster change and the older plan.
const el = document.getElementById("s");
const c = {game: "40k", side: "A", k: "a", opp: "b", deck: require("../../web/missions_40k.json"), ownName: "Necrons", enemyName: "Orks",
  setup: {fa: "Necrons", fb: "Orks", la: "10 Necron Warriors", lb: "20 Boyz", da: "", db: "", ma: "Take and Hold", mb: "Take and Hold"},
  own: [{name: "Necron Warriors"}], enemy: [{name: "Boyz"}]};
const click = sel => el.querySelector(sel).dispatchEvent(new dom.window.MouseEvent("click", {bubbles: true}));
T.render(el, c, {});
const focus = el.querySelector("[data-today-focus]").textContent;
assert.match(el.textContent, /Training with/);
assert.match(focus, /Emphasis · Scoring · Roles · Resources · Delivery/);
assert.match(focus, /Pip's suggestion for this army: .*Coaching judgment, not a finding/);
assert.match(focus, /Changed since version 1 · added 10 Immortals, C'tan Shard of the Nightbringer · removed 5 Immortals/);
assert.match(focus, /1 saved playbook was written for an older version \(v1\)/);

// Your own emphasis replaces the suggestion and survives a backup round trip.
for (const box of el.querySelectorAll("[data-today-emph]")) box.checked = ["Scoring", "Endgame"].includes(box.value);
click("[data-today-emph-save]");
assert.match(el.querySelector("[data-today-msg]").textContent, /Emphasis saved for My Necrons/);
assert.match(el.querySelector("[data-today-focus]").textContent, /Emphasis · Scoring · Endgame\s+Your choice\./);
const copy = W.create({storage: mem()}); copy.init();
assert.ok(copy.importText(S.exportText()).ok);
assert.deepEqual(A.emphasis(copy.active("40k"), copy.record().profile).skills, ["Scoring", "Endgame"]);
click("[data-today-emph-reset]");
assert.deepEqual(A.emphasis(S.active("40k"), S.record().profile).skills, A.DEFAULTS.necrons.skills);
assert.equal(S.setEmphasis("army-missing", ["Scoring"]), false);

// Switching the 40K focus to Orks changes no saved plan.
S.saveArmy({game: "40k", faction: "Orks", name: "My Orks", text: "20 Boyz\nWarboss"});
assert.equal(S.active("40k").faction, "Orks");
const card = PR.cardText(S.playbooks("40k")[0], PR.planArmy(S.playbooks("40k")[0]));
assert.match(card.split("\n")[1], /^My Necrons v1 · /);
const host = document.createElement("div");
PR.render(host, {game: "40k", k: "a", setup: c.setup}, {});
assert.match(host.querySelector(".pip-plan-list").textContent, /My Necrons v1 · made for an older version \(now v2\)/);
T.render(el, c, {});
assert.match(el.querySelector("[data-today-focus]").textContent, /Emphasis · Counterplay · Delivery · Timing · Roles/);
// Today's session names the army, leads with an evidence pattern and shows its rule.
g.WHSkillProfile = require("../../web/skill_profile.js");
S.setActive("40k", nec.id);
const necNow = S.active("40k");
for (const id of ["p1", "p2"]) S.addAttempt({game: "40k", id, source: "drill", skill: "Scoring", ok: false, army: {id: necNow.id, v: 2}}, {title: "Scoring " + id, army: {id: necNow.id, v: 2}});
T.render(el, c, {});
assert.match(el.querySelector(".pip-today-main h3").textContent, /Today's session · My Necrons/);
assert.match(el.querySelector(".pip-today-main li .src").textContent, /^Repeated mistake · Scoring\. Two or more wrong answers/);
assert.match(el.querySelector("[data-today-evidence]").textContent, /Scoring · Repeated mistake/);
assert.match(el.querySelector("[data-today-evidence]").textContent, /First answers on new positions 0 \/ 2 right/);
assert.match(el.querySelector("[data-today-evidence]").textContent, /not your ability/);
assert.match(el.querySelector("[data-today-mismatch]").textContent, /use Army A in setup \(Necrons\), not My Necrons/, "the list on screen is not the saved version");
T.render(el, {...c, setup: {...c.setup, la: necNow.versions.at(-1).text}}, {});
assert.equal(el.querySelector("[data-today-mismatch]"), null);
console.log("army focus ok");
