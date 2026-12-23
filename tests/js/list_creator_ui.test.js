// List creator panel (WHListCreator.mount) in jsdom: lists interactions, builds a list, hands it to Matchup.
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom");
const read = name => fs.readFileSync(path.join(__dirname, "../../web", name), "utf8");
const F = require("./fixtures/list_creator_rosters.js");
const LP = require("../../web/listparse.js");
const tick = () => new Promise(r => setTimeout(r, 0));

(async () => {
  // the page wires the tab: a nav link, a section the router knows, the script and its init
  const html = read("index.html");
  assert.match(html, /<a href="#lists" data-view="lists">List creator<\/a>/);
  assert.match(html, /<section id="v-lists" hidden>/);
  assert.match(html, /"reminders", "lists", "units"/);
  assert.match(html, /<script src="list_creator.js"><\/script>/);
  assert.ok(!/know thy enemy/i.test(read("list_creator.js")));

  const {window: w} = new JSDOM(`<!doctype html><div id="host"></div>`, {url: "https://example.org/#lists", runScripts: "outside-only"});
  w.eval(read("aos_listcheck.js")); w.eval(read("aos_renown.js")); w.eval(read("army_rules.js")); w.eval(read("list_creator.js"));
  let game = "40k", used = null;
  let armyNames = ["Testers"];
  const rules = {"40k": {Testers: F.forty, Rivals: {...F.forty, faction: "Rivals"}}, aos: {Testers: F.aos}}, freq = {"40k": F.freq40, aos: F.freqAos};
  const panel = w.WHListCreator.mount(w.document.getElementById("host"), {
    game: () => game, armies: () => armyNames, rulesFor: async a => rules[game][a], parse: (r, t, g) => LP.parse(r, t, g),
    fetch: async url => ({ok: true, json: async () => /renown/.test(url) ? F.renown : freq[/aos/.test(url) ? "aos" : "40k"]}),
    use: (side, res) => { used = {side, res}; }
  });
  const q = id => w.document.getElementById(id);
  panel.refresh(); await tick(); await tick();
  assert.match(q("lc-st").textContent, /\d+ interactions found in the Testers rules\. How uncommon a unit is comes from 100 event lists\./);
  const items = [...w.document.querySelectorAll(".lc-it")];
  assert.ok(items.length >= 5);
  assert.ok(items.every(d => d.querySelector("blockquote.lc-q")), "every interaction quotes its rule");
  // filter by kind
  q("lc-kind").value = "leader"; q("lc-kind").dispatchEvent(new w.Event("change"));
  assert.ok([...w.document.querySelectorAll(".lc-it summary b")].every(b => /leading/.test(b.textContent)));
  q("lc-kind").value = ""; q("lc-kind").dispatchEvent(new w.Event("change"));
  // build around a chosen interaction
  const btn = w.document.querySelector('[data-lc-seed^="grant"]');
  btn.click();
  const text = q("lc-text").value;
  assert.match(text, /^Testers\nTest Host\nStrike Force \(\d+ Points\)/);
  assert.equal(w.WHArmyRules.limitOf(text,"40k").limit,2000);
  assert.match(text,/Points used: \d+/);
  assert.match(w.document.querySelector(".lc-why li").textContent, /^Murder Engine/);
  assert.equal(w.document.querySelector(".lc-res h4").textContent, "Built around");
  assert.match(q("lc-out").textContent, /recognised every line/);
  assert.match(q("lc-out").textContent, /not a win-rate forecast/);
  // another list changes the seed
  q("lc-go").click(); q("lc-again").click();
  assert.equal(panel.state.seedNo, 3, "Another list moves to the next seed");
  q("lc-unit").value="Gate Engine"; q("lc-lock").click();
  q("lc-unit").value="Scouts"; q("lc-exclude").click();
  for (let i=0;i<3;i++) {
    q("lc-again").click();
    assert.match(q("lc-text").value,/Gate Engine/);
    assert.doesNotMatch(q("lc-text").value,/Scouts/);
  }
  assert.match(w.WHListCreator.build(F.forty,"40k",{points:200,locked:["Gate Engine","Scouts"]}).reason,/210 points/);
  while (w.document.querySelector("[data-lc-release]")) w.document.querySelector("[data-lc-release]").click();
  q("lc-go").click();
  // hand to Matchup
  q("lc-use-b").click();
  assert.equal(q("lc-ror-l").hidden, true, "no Regiments of Renown in 40K");
  assert.equal(used.side, "b"); assert.equal(used.res.army, "Testers"); assert.equal(used.res.text, q("lc-text").value);
  // saved lists: kept in this browser; open hands the same text to Matchup; delete removes it
  const built = q("lc-text").value;
  q("lc-save").click(); q("lc-save").click();
  assert.equal(JSON.parse(w.localStorage.getItem("wh-lc-saved-v1")).length, 1, "saving the same list twice keeps one");
  assert.match(q("lc-saved").textContent, /Saved lists \(1\)/);
  q("lc-again").click();
  w.document.querySelector("[data-lc-saved-open]").click();
  assert.equal(q("lc-text").value, built); assert.match(q("lc-out").textContent, /A saved list/);
  q("lc-use-a").click(); assert.equal(used.side, "a"); assert.equal(used.res.text, built); assert.equal(used.res.army, "Testers");
  w.document.querySelector("[data-lc-saved-del]").click();
  assert.equal(q("lc-saved").textContent, ""); assert.equal(JSON.parse(w.localStorage.getItem("wh-lc-saved-v1")).length, 0);
  const key = "wh-lc-saved-v1", saved = () => JSON.parse(w.localStorage.getItem(key));
  q("lc-undo").click(); assert.equal(saved()[0].text, built);
  const snapshot = saved(), writeList = w.Storage.prototype.setItem;
  w.Storage.prototype.setItem = () => { throw Error("quota"); };
  w.document.querySelector("[data-lc-saved-del]").click();
  assert.match(q("lc-st").textContent,/Storage failed/);
  assert.ok(w.document.querySelector("[data-lc-saved-del]"));
  w.Storage.prototype.setItem = writeList;
  q("lc-again").click();
  const draft = q("lc-text").value;
  const full = Array.from({length:40}, (_,i) => ({...snapshot[0],game:i ? "40k":"aos",text:String(i)}));
  w.localStorage.setItem(key,JSON.stringify(full));
  q("lc-save").click(); q("lc-cancel").click();
  assert.deepEqual(saved(),full); assert.equal(q("lc-text").value,draft);
  q("lc-save").click(); q("lc-replace-row").value="1"; q("lc-replace-row").onchange(); q("lc-replace").click();
  assert.equal(saved()[0].text,draft); assert.deepEqual(saved().slice(1),full.filter((_,i)=>i!==1));
  const prior = saved();
  w.document.querySelector('[data-lc-saved-del="12"]').click(); q("lc-undo").click();
  assert.deepEqual(saved(),prior);
  w.localStorage.removeItem(key);
  // my models: saved per army in this browser; "Only models I own" builds from them
  assert.equal(q("lc-own-only").disabled, true, "nothing to build from until models are saved");
  assert.match(q("lc-coll-n").textContent, /none saved/);
  q("lc-coll-text").value = "10 Bone Warriors\nCryptek Lord\n3 Hunter Pack\nGrand Herald\nMystery Unit";
  q("lc-coll-save").click();
  assert.equal(w.localStorage.getItem("wh-collection-v1"), null);
  assert.match(q("lc-coll-prev").textContent, /Unread entries: Mystery Unit/);
  q("lc-coll-yes").click();
  assert.match(q("lc-coll-st").textContent, /Saved 4 units for Testers\. Not matched to a unit with points: Mystery Unit\./);
  assert.deepEqual(JSON.parse(w.localStorage.getItem("wh-collection-v1")).armies["40k|Testers"], {"Bone Warriors": 10, "Cryptek Lord": 1, "Hunter Pack": 3, "Grand Herald": 1});
  assert.equal(q("lc-own-only").checked, true, "saving models turns the option on");
  assert.equal(q("lc-coll-text").value, "10 Bone Warriors\n1 Cryptek Lord\n1 Grand Herald\n3 Hunter Pack", "the box shows what was saved");
  q("lc-go").click();
  assert.match(q("lc-out").querySelector(".lc-owned").textContent, /Built only from models you own: \d of the 4 units you can field\./);
  assert.ok(!/Scouts|Gate Engine|Iron Sentinels/.test(q("lc-text").value), "no unit outside the collection");
  armyNames = ["Testers", "Rivals"];
  for (const id of ["lc-dive", "lc-themes", "lc-dive-all"]) {
    q(id).click(); for (let i = 0; i < 5; i++) await tick();
    assert.ok(panel.state.gallery.length, id);
    for (const r of panel.state.gallery) {
      assert.equal(r.army, "Testers", "skip armies with no saved inventory");
      assert.ok(r.owned && r.owned.used <= 4);
      assert.ok(r.picks.filter(p => p.unit.name === "Hunter Pack").reduce((n, p) => n + p.models, 0) <= 3);
    }
    assert.equal(q("lc-gallery").querySelectorAll(".lc-owned").length, panel.state.gallery.length);
  }
  armyNames = ["Testers"];
  w.localStorage.setItem("wh-collection-v1", JSON.stringify({v: 1, armies: {"40k|Testers": {Scouts: 5}}}));
  q("lc-dive").click(); await tick(); await tick();
  assert.match(q("lc-gallery").textContent, /No list fits the models you saved/);
  assert.equal(q("lc-text"), null, "no stale results on an empty gallery");
  assert.equal(q("lc-own-only").checked, true);
  q("lc-widen").click(); await tick(); await tick();
  assert.equal(q("lc-own-only").checked, false);
  assert.match(q("lc-gallery").textContent, /Exploratory list\. Missing from saved models:/);
  q("lc-own-only").checked = false; q("lc-go").click(); assert.equal(q("lc-out").querySelector(".lc-owned"), null);
  q("lc-coll-clear").click();
  assert.equal(JSON.parse(w.localStorage.getItem("wh-collection-v1")).armies["40k|Testers"], undefined); assert.equal(q("lc-own-only").disabled, true);
  const stock = () => JSON.parse(w.localStorage.getItem("wh-collection-v1")).armies["40k|Testers"];
  const review = text => { q("lc-coll-text").value = text; q("lc-coll-save").click(); };
  review("2 Hunter Pack");
  q("lc-coll-yes").click();
  assert.equal(stock(),undefined,"ambiguous quantity requires an answer");
  assert.match(q("lc-coll-diff").textContent,/Choose models or units/);
  q("lc-qty-0").value = "2"; q("lc-qty-0").dispatchEvent(new w.Event("change"));
  assert.match(q("lc-coll-diff").textContent, /Add: 2 Hunter Pack/);
  q("lc-coll-yes").click();
  assert.deepEqual(stock(), {"Hunter Pack": 2});
  assert.equal(q("lc-coll-text").value, "Hunter Pack (2 models)");
  review("2 Hunter Pack");
  q("lc-qty-0").value = "6"; q("lc-qty-0").dispatchEvent(new w.Event("change"));
  assert.match(q("lc-coll-diff").textContent, /Add: 4 Hunter Pack/);
  q("lc-coll-yes").click();
  assert.deepEqual(stock(), {"Hunter Pack": 6});
  for (const bad of ["", "Unknown unit <script>"]) {
    review(bad);
    assert.equal(q("lc-coll-yes"), null);
    assert.deepEqual(stock(), {"Hunter Pack": 6});
    assert.equal(q("lc-coll-text").value, bad);
  }
  const partial = "5 Scouts\nUnknown unit <script>";
  review(partial);
  assert.match(q("lc-coll-diff").textContent, /Add: 5 Scouts\. Remove: 6 Hunter Pack/);
  assert.match(q("lc-coll-prev").textContent, /Unread entries: Unknown unit <script>/);
  assert.equal(q("lc-coll-prev").querySelector("script"), null);
  q("lc-coll-no").click();
  assert.deepEqual(stock(), {"Hunter Pack": 6});
  assert.equal(q("lc-coll-text").value, partial);
  review(partial);
  const write = w.Storage.prototype.setItem;
  w.Storage.prototype.setItem = () => { throw Error("quota"); };
  q("lc-coll-yes").click();
  assert.match(q("lc-coll-st").textContent, /Storage failed/);
  assert.equal(q("lc-coll-text").value, partial);
  assert.deepEqual(stock(), {"Hunter Pack": 6});
  w.Storage.prototype.setItem = write;
  q("lc-coll-text").dispatchEvent(new w.Event("input"));
  assert.equal(q("lc-coll-yes"), null, "edits invalidate old previews");
  q("lc-coll-clear").click();
  assert.equal(stock(), undefined, "explicit clear still removes inventory");
  q("lc-go").click();
  // a fun opponent from another army, then both into Matchup (A = this list, B = the opponent)
  armyNames = ["Testers", "Rivals"];
  q("lc-vs").click(); for (let i = 0; i < 4; i++) await tick();
  assert.match(q("lc-opp").textContent, /Opponent: Rivals/);
  const theirs = q("lc-opp-text").value;
  q("lc-play").click(); for (let i = 0; i < 4; i++) await tick();
  assert.equal(used.side, "b"); assert.equal(used.res.army, "Rivals"); assert.equal(used.res.text, theirs);
  q("lc-go").click(); assert.equal(q("lc-opp").innerHTML, "", "a new list clears the old opponent");
  armyNames = ["Testers"];
  // AoS: the regiment check runs on the built list; Leader filter hidden
  game = "aos"; panel.refresh(); await tick(); await tick();
  assert.equal(q("lc-kind").querySelector('option[value="leader"]').hidden, true);
  q("lc-go").click();
  assert.match(q("lc-text").value, /General's Regiment/);
  assert.match(q("lc-out").textContent, /regiment check found no problems/);
  // Regiments of Renown: offered in AoS only (hidden for 40K above), none by default; a picked one is in the list
  assert.equal(q("lc-ror-l").hidden, false); assert.equal(q("lc-ror").value, "");
  assert.deepEqual([...q("lc-ror").options].map(o => o.value), ["", "auto", "Wandering Band"]);
  q("lc-ror").value = "Wandering Band"; q("lc-go").click();
  assert.match(q("lc-text").value, /Regiment of Renown\n• (5 )?Wandering Band \(150\)/);
  assert.match(q("lc-out").querySelector(".lc-ror").textContent, /Wandering Band \(150 points\)/);
  assert.match(q("lc-out").textContent, /Allied models not verified: Wandering Band/);
  q("lc-ror").value = "";
  q("lc-rors").click(); await tick(); await tick();
  assert.match(q("lc-gallery").textContent, /Regiments of Renown: Testers/);
  // deep dive this army: a card per formation / Army of Renown, best first; the best one opens
  q("lc-dive").click(); await tick(); await tick();
  const cards = [...w.document.querySelectorAll(".lc-card")];
  assert.equal(cards.length, 3, "two formations and the Grand Host Army of Renown");
  assert.match(q("lc-gallery").textContent, /3 lists from 3 battle formations and Armies of Renown/);
  const funs = cards.map(c => +c.querySelector(".tag").textContent.replace("fun ", ""));
  assert.ok(funs[0] >= funs[1] && funs[1] >= funs[2]);
  assert.ok(cards.some(c => /own rules name no unit or narrow keyword/.test(c.textContent)));
  assert.match(q("lc-out").textContent, /Fun score [\d.]+: each interaction counts 1/);
  const aorCard = cards.findIndex(c => /Army of Renown: Grand Host/.test(c.textContent));
  w.document.querySelector(`[data-lc-open="${aorCard}"]`).click();
  assert.match(q("lc-text").value, /Army of Renown - Grand Host/);
  // the Army of Renown's roster options are checked: only its units, its general leads
  assert.ok(!/Blood Lord|Bat Swarm/.test(q("lc-text").value), "units the Army of Renown doesn't allow stay out");
  assert.match(q("lc-text").value, /Grave King \(General\)/);
  assert.match(q("lc-out").textContent, /nor did the Army of Renown roster check/);
  assert.ok(!/not in the page's roster data/.test(q("lc-out").textContent));
  assert.match(html, /<script src="aos_renown.js"><\/script>/);
  assert.match(html, /WHRenown\.check\(roster, m\.found\)/, "Matchup's list check runs the roster check too");
  // themes: the select lists them by kind; a themed list says so; Thematic lists builds one per theme
  assert.deepEqual([...q("lc-theme").querySelectorAll("optgroup")].map(g => g.label), ["Armies of Renown", "Sub-factions and orders"]);
  // Build by: rules (theme picker hidden) or theme; an unset interaction type or theme is picked by the tool, which says so
  assert.equal(q("lc-theme-l").hidden, true, "rules mode hides the theme picker");
  assert.equal(q("lc-kind").value, ""); assert.equal(q("lc-kind").options[0].textContent, "Let the tool choose");
  q("lc-go").click();
  assert.match(q("lc-out").querySelector(".lc-picked").textContent, /^Chosen for you: interaction type (rules that name another unit|rules for a rare keyword|keyword hand-offs|critical-hit engines|any)\. Set them yourself to choose\.$/);
  assert.ok(!/· Vampire ·/.test(q("lc-out").querySelector("h3").textContent), "rules mode: no theme");
  q("lc-mode").value = "theme"; q("lc-mode").dispatchEvent(new w.Event("change"));
  assert.equal(q("lc-theme-l").hidden, false);
  q("lc-go").click();
  assert.match(q("lc-out").querySelector(".lc-picked").textContent, /^Chosen for you: theme (Grand Host|Vampire), interaction type /);
  q("lc-theme").value = "kw:VAMPIRE"; q("lc-kind").value = "crit"; q("lc-go").click();
  assert.match(q("lc-out").querySelector("h3").textContent, /Testers · Vampire · /);
  assert.match(q("lc-out").textContent, /Theme: Every key unit has the VAMPIRE keyword/);
  assert.equal(q("lc-out").querySelector(".lc-picked"), null, "nothing left for the tool to choose");
  q("lc-theme").value = ""; q("lc-kind").value = ""; q("lc-mode").value = "rules"; q("lc-mode").dispatchEvent(new w.Event("change"));
  q("lc-themes").click(); await tick(); await tick();
  assert.match(q("lc-gallery").textContent, /^Thematic lists: Testers/);
  assert.ok(w.document.querySelectorAll(".lc-card").length >= 1);
  assert.match(q("lc-st").textContent, /Thematic lists done: \d+ lists\./);
  assert.match(w.document.querySelector(".lc-card").textContent, /% theme/);
  // deep dive every army: one best list per army
  q("lc-dive-all").click(); for (let i = 0; i < 6; i++) await tick();
  assert.match(q("lc-gallery").textContent, /^Deep dive: every army/);
  assert.equal(w.document.querySelectorAll(".lc-card").length, 1, "one army in this test");
  assert.match(q("lc-st").textContent, /Deep dive done: 1 army\./);
  // kind to the opponent off: never fewer interactions listed
  const on = w.document.querySelectorAll(".lc-it").length;
  q("lc-friendly").checked = false; q("lc-friendly").dispatchEvent(new w.Event("change"));
  assert.ok(w.document.querySelectorAll(".lc-it").length >= on);
  console.log("list_creator_ui ok");
})().catch(e => { console.error(e); process.exit(1); });
