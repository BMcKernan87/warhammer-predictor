// Permanent army history and recoverable copies (M2, 2026-12-18). Synthetic data only.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const W = require("../../web/coach_record.js");
const mem = () => { const m = new Map(); return {m, getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; };
function store(st = mem(), start = Date.UTC(2026, 11, 18, 12)) {
  let t = start;
  const s = W.create({storage: st, now: () => (t += 1000)}); s.init();
  s.tick = ms => { t += ms; };
  return s;
}

test("every version keeps what was decided with it", () => {
  const s = store();
  const a = s.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "10 Immortals\n5 Lychguard", detachments: "Awakened Dynasty"});
  s.savePlaybook({game: "40k", opponent: "Orks", plan: "Hold", army: {id: a.id, v: 1}});
  s.saveGame({game: "40k", date: "2026-12-10", opponent: "Orks", result: "win"});
  s.addAttempt({game: "40k", id: "q1", source: "drill", skill: "Scoring", ok: true}, {army: {id: a.id, v: 1}});
  s.addAttempt({game: "40k", id: "q2", source: "drill", skill: "Roles", ok: false}, {army: {id: a.id, v: 1}});
  s.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "10 Immortals\n3 Lokhust Heavy Destroyers", detachments: "Hypercrypt Legion"});
  const h = s.history(a.id);
  assert.deepEqual(h.map(r => r.v), [1, 2]);
  assert.deepEqual([h[0].games.length, h[0].playbooks.length, h[0].answers, h[0].right], [1, 1, 2, 1]);
  assert.deepEqual([h[1].added, h[1].removed, h[1].detachmentChanged], [["3 Lokhust Heavy Destroyers"], ["5 Lychguard"], true]);
  assert.equal(h[1].games.length, 0);
  assert.equal(s.history("nope"), null);
});

test("an erase can be undone from the copy kept just before it", () => {
  const st = mem(), s = store(st);
  s.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "10 Immortals"});
  s.saveGame({game: "40k", date: "2026-12-10", opponent: "Orks"});
  const r = s.eraseAll();
  assert.equal(r.copy, true);
  assert.equal(s.armies("40k").length, 0);
  const copies = s.snapshots();
  assert.equal(copies.at(-1).reason, "before erase");
  const back = s.restoreSnapshot(copies.at(-1).at);
  assert.equal(back.ok, true);
  assert.equal(s.armies("40k").length, 1);
  assert.equal(s.games("40k").length, 1);
  // a reload of the same storage still has it
  assert.equal(store(st).armies("40k").length, 1);
});

test("copies: one a day, one before each import, at most five, never at the record's expense", () => {
  const st = mem(), s = store(st);
  assert.equal(s.snapshots().length, 0, "an empty record keeps no copy");
  s.saveArmy({game: "40k", faction: "Orks", text: "20 Boyz"});
  assert.equal(s.snapshot("manual"), true);
  assert.equal(s.snapshot("manual"), false, "unchanged since the last copy");
  s.importText(s.exportText());
  assert.ok(s.snapshots().length <= 2);
  for (let i = 0; i < 8; i++) { s.saveArmy({game: "40k", faction: "Orks", text: "20 Boyz\n" + i + " Nobz"}); s.snapshot("manual"); }
  assert.equal(s.snapshots().length, 5);
  // daily copy on start only when the newest is a day old
  const n = s.snapshots().length;
  assert.equal(s.snapshot("daily", true), false);
  s.tick(864e5 + 1); s.saveArmy({game: "40k", faction: "Orks", text: "30 Boyz"});
  assert.equal(s.snapshot("daily", true), true);
  assert.equal(s.snapshots().length, Math.min(5, n + 1));
  // storage full: the record is still written, the copies give way
  const real = st.setItem;
  st.setItem = (k, v) => { if (k === W.LOCAL_KEY && st.getItem(W.SNAP_KEY) != null) throw Error("QuotaExceededError"); real(k, v); };
  s.saveArmy({game: "40k", faction: "Orks", text: "40 Boyz"});
  assert.equal(s.status().local, true);
  assert.equal(s.snapshots().length, 0);
  assert.ok(s.clearSnapshots());
});

test("Today shows the version history and the copies, and records when a backup was exported", async () => {
  const dom = new JSDOM('<!doctype html><div id="s"></div>', {url: "https://example.test/"});
  const g0 = globalThis, keep = {};
  for (const k of ["window", "document", "WHRecord", "WHPractice"]) keep[k] = g0[k];
  Object.assign(g0, {window: dom.window, document: dom.window.document});
  const s = store();
  const a = s.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "10 Immortals"});
  s.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "10 Immortals\n5 Lychguard"});
  s.snapshot("manual");
  g0.WHRecord = Object.assign(s, {lib: W});
  try {
    delete require.cache[require.resolve("../../web/practice.js")]; delete require.cache[require.resolve("../../web/today.js")];
    g0.WHPractice = require("../../web/practice.js");
    const TD = require("../../web/today.js"), el = dom.window.document.getElementById("s"), loads = [];
    const c = {game: "40k", side: "A", k: "a", opp: "b", deck: require("../../web/missions_40k.json"), ownName: "Necrons", enemyName: "Orks",
      setup: {fa: "Necrons", fb: "Orks", la: "10 Immortals", lb: "20 Boyz"}, own: [{name: "Immortals"}], enemy: [{name: "Boyz"}]};
    TD.render(el, c, {start: () => {}, loadArmy: async (side, army) => loads.push([side, army.versions.map(v => v.v)]), open: () => {}});
    const hist = el.querySelector("[data-today-history]");
    assert.match(hist.textContent, /Version history · 2 versions/);
    assert.match(hist.textContent, /Added 5 Lychguard/);
    el.querySelector('[data-today-loadv="1"]').dispatchEvent(new dom.window.MouseEvent("click", {bubbles: true}));
    await new Promise(r => setTimeout(r, 0));
    {
      assert.deepEqual(loads.pop(), ["a", [1]], "loads that version, not the latest");
      assert.match(el.querySelector("[data-today-lastexport]").textContent, /No backup file exported/);
      assert.match(el.querySelector("[data-today-copies]").textContent, /Copies on this device · 1/);
      s.markExported();
      TD.render(el, c, {start: () => {}, loadArmy: () => {}, open: () => {}});
      assert.match(el.querySelector("[data-today-lastexport]").textContent, /Last backup file exported/);
      assert.equal(a.game, "40k");
    }
  } finally { Object.assign(g0, keep); for (const k of Object.keys(keep)) if (keep[k] === undefined) delete g0[k]; }
});
