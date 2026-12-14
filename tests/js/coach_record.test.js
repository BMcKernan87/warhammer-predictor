// The coaching record: stable unit ids, seen-position tracking, legacy migration,
// recommendations with reasons, progress counts, backup import and erase.
// Synthetic data only, with an in-memory storage and a fixed clock.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const W = require("../../web/coach_record.js");

function memory(seed = {}) {
  const m = new Map(Object.entries(seed));
  return {getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m};
}
function store(seed, t0 = Date.UTC(2026, 11, 14, 12)) {
  let t = t0;
  const s = W.create({storage: memory(seed), now: () => t});
  s.init();
  return {s, tick: ms => (t += ms), at: () => t};
}
const q = (skill, title, variant, id) => ({id: id || skill + title + variant, skill, title, variant});
const answer = (s, item, ok, extra = {}) => s.addAttempt({game: "40k", id: item.id, source: "drill", skill: item.skill, ok, ...extra}, {title: item.title, variant: item.variant});

test("unit ids survive reordering, renaming a size and a duplicate squad", () => {
  const {s} = store();
  const a = s.saveArmy({game: "40k", faction: "Necrons", text: "10 Immortals\n10 Immortals\nTechnomancer\n6 Canoptek Wraiths"});
  const v1 = a.versions[0].units;
  assert.equal(new Set(v1.map(u => u.uid)).size, 4);
  const b = s.saveArmy({game: "40k", faction: "Necrons", text: "Technomancer\n10 Immortals\n3 Canoptek Wraiths\n10 Immortals"});
  assert.equal(b.id, a.id, "same army, new version");
  assert.equal(b.versions.length, 2);
  const v2 = b.versions[1].units;
  const uid = line => v1.find(u => u.line === line).uid;
  assert.equal(v2[0].uid, uid("Technomancer"));
  assert.deepEqual(new Set([v2[1].uid, v2[3].uid]), new Set(v1.filter(u => u.line === "10 Immortals").map(u => u.uid)));
  assert.equal(v2[2].uid, uid("6 Canoptek Wraiths"), "a size change keeps the unit's id");
  assert.equal(s.saveArmy({game: "40k", faction: "Necrons", text: "Technomancer\n10 Immortals\n3 Canoptek Wraiths\n10 Immortals"}).versions.length, 2, "unchanged text adds no version");
  assert.equal(s.active("40k").id, a.id);
  assert.deepEqual(s.armyFor("40k", "Necrons", "Technomancer\n10 Immortals\n3 Canoptek Wraiths\n10 Immortals"), {id: a.id, v: 2});
  assert.equal(s.saveArmy({game: "40k", faction: "Necrons", text: "  \n "}), null);
});

test("a renamed position of the same type counts as familiar, a repeat as a retry", () => {
  const {s} = store();
  const first = answer(s, q("Scoring", "Should you leave home?", 0, "p1"), true);
  assert.equal(first.seen, "new");
  assert.equal(answer(s, q("Scoring", "Should you leave home?", 0, "p2"), true).seen, "familiar");
  assert.equal(answer(s, q("Scoring", "Should you leave home?", 0, "p1"), true).seen, "retry");
  assert.equal(answer(s, q("Scoring", "Should you leave home?", 1, "p3"), false).seen, "new", "the changed fact is its own type");
  const p = s.progress("40k").skills[0];
  assert.deepEqual([p.newOk, p.newN, p.famOk, p.famN, p.retries], [1, 2, 1, 1, 1]);
});

test("every attempt names its rules bundle and the saved army it used", () => {
  const {s} = store();
  globalThis.IDX = {"40k": {edition: "11th", last_update: "2026-12-11 22:06:35", snapshot_sha256: "45c56b1ccb013ec0abcdef"}};
  const army = s.saveArmy({game: "40k", faction: "Orks", text: "20 Boyz"});
  const a = s.addAttempt({game: "40k", id: "x", source: "drill", skill: "Roles", ok: true}, {title: "T", army: {id: army.id, v: 1}});
  assert.deepEqual(a.bundle, {game: "40k", edition: "11th", date: "2026-12-11 22:06:35", sha: "45c56b1ccb01"});
  assert.deepEqual(a.army, {id: army.id, v: 1});
  delete globalThis.IDX;
});

test("older practice history is brought in once, labelled, and cannot certify a new position type", () => {
  const legacy = [{game: "40k", id: "old1", source: "drill", skill: "Scoring", ok: false, at: 1, attemptId: "a-old1"},
    {game: "40k", id: "bad", source: "drill"}];
  const {s} = store({"pip-practice-v1-40k": JSON.stringify(legacy)});
  const rows = s.attempts("40k");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].legacy, true);
  assert.equal(s.status().migrated.count, 1);
  const p = s.progress("40k");
  assert.equal(p.legacy, 1);
  assert.deepEqual([p.skills[0].legacyOk, p.skills[0].legacyN, p.skills[0].newN], [0, 1, 0]);
  assert.equal(s.init(), 0, "a second start does not import again");
});

test("recommendations come with reasons: follow-up, confident miss, due revisit, delayed variant, then new types", () => {
  const items = [q("Scoring", "Leave home?", 0), q("Scoring", "Leave home?", 1), q("Denial", "Contest which?", 0), q("Denial", "Contest which?", 1),
    q("Roles", "Cover every job?", 0), q("Roles", "Cover every job?", 1)];
  const {s, tick} = store();
  answer(s, items[0], true);          // solved first position
  answer(s, items[2], false, {confidence: 90});
  let r = s.recommend("40k", items);
  assert.equal(r[0].kind, "confident");
  assert.match(r[0].reason, /90% sure and missed “Contest which\?”/);
  assert.equal(items[r[0].index].skill, "Denial");
  assert.notEqual(items[r[0].index].id, items[2].id, "the miss returns as a different position");
  tick(21 * 3600e3);
  r = s.recommend("40k", items);
  assert.ok(r.some(x => x.kind === "variant" && items[x.index] === items[1]), "the solved position's changed fact is due");
  const g = s.saveGame({game: "40k", date: "2026-12-20", opponent: "Orks", goal: "Keep a fallback", next: true});
  const f = s.bookmark(g.id, {round: 2, phase: "Charge", did: "Charged the Boyz with the Wraiths", skill: "Roles"});
  r = s.recommend("40k", items);
  assert.equal(r[0].kind, "game");
  assert.match(r[0].reason, /Follow-up from your game on 2026-12-20: Charged the Boyz/);
  assert.equal(items[r[0].index].skill, "Roles");
  answer(s, items[4], true);
  assert.ok(s.assignments("40k").find(a => a.id === f.id).done, "answering that skill closes the follow-up");
  assert.ok(new Set(r.map(x => x.index)).size === r.length, "no duplicates");
});

test("a skip changes nothing: the recorded miss keeps its recommendation", () => {
  const items = [q("Denial", "Contest which?", 0), q("Denial", "Contest which?", 1)];
  const {s} = store();
  answer(s, items[0], false, {confidence: 75});
  assert.equal(s.recommend("40k", items)[0].kind, "confident");
  assert.equal(s.recommend("40k", items)[0].kind, "confident");
  answer(s, items[1], true);
  assert.notEqual(s.recommend("40k", items)[0]?.kind, "confident", "a later success on that skill clears it");
});

test("backup round trip merges without overwriting, and a damaged file changes nothing", () => {
  const one = store().s, two = store().s;
  answer(one, q("Scoring", "A", 0, "p1"), true);
  one.saveArmy({game: "aos", faction: "Soulblight Gravelords", text: "Prince Vhordrai\n10 Blood Knights"});
  answer(two, q("Roles", "B", 0, "p9"), false);
  const text = one.exportText();
  const r = two.importText(text);
  assert.equal(r.ok, true);
  assert.deepEqual([r.attempts, r.armies], [1, 1]);
  assert.equal(two.attempts("40k").length, 2);
  assert.equal(two.importText(text).attempts, 0, "importing twice adds nothing");
  const before = two.exportText();
  for (const bad of ["{", JSON.stringify({format: "other"}), JSON.stringify({format: W.FORMAT, record: {schema: 2}}),
    JSON.stringify({format: W.FORMAT, record: {...JSON.parse(text).record, attempts: {x: {attemptId: "y"}}}})]) {
    const res = two.importText(bad);
    assert.equal(res.ok, false);
    assert.match(res.error, /Nothing was changed/);
  }
  assert.equal(JSON.parse(two.exportText()).record.attempts.length, JSON.parse(before).record.attempts.length);
  assert.deepEqual(JSON.parse(two.exportText()).record, JSON.parse(before).record);
});

test("compaction trims notes but keeps counts and the seen-position list", () => {
  const rec = W.empty();
  for (let i = 0; i < 5; i++) rec.attempts["a" + i] = {attemptId: "a" + i, game: "40k", id: "p" + i, skill: "Scoring", source: "drill", ok: true, at: i, position: "long text", reason: "why"};
  rec.exposure["id:p0"] = {first: 0};
  W.compact(rec, 2);
  const rows = Object.values(rec.attempts);
  assert.equal(rows.filter(a => a.compact).length, 3);
  assert.ok(rows.filter(a => a.compact).every(a => a.position === undefined && a.ok === true));
  assert.ok(rec.exposure["id:p0"]);
});

test("erase removes everything, including the older per-device list", () => {
  const mem = memory({"pip-practice-v1-aos": JSON.stringify([{game: "aos", id: "o", source: "drill", skill: "Priority", ok: true, at: 1}])});
  const s = W.create({storage: mem, now: () => 5});
  s.init();
  assert.equal(s.attempts("aos").length, 1);
  s.eraseAll();
  assert.equal(s.attempts("aos").length, 0);
  assert.equal(mem.getItem("pip-practice-v1-aos"), null);
  const again = W.create({storage: mem, now: () => 6});
  again.init();
  assert.equal(again.attempts("aos").length, 0);
});

test("private sync: loads remote attempts, uploads local ones, and falls back when refused", async () => {
  const docs = new Map([["att-r1", {attemptId: "r1", game: "aos", id: "x", source: "drill", skill: "Priority", ok: true, at: 3}]]);
  const col = {get: async () => ({docs: [...docs].map(([id, v]) => ({id, data: () => v}))}),
    doc: id => ({set: async v => docs.set(id, v), delete: async () => docs.delete(id)})};
  const db = {collection: path => { assert.equal(path, "data/users/u-1"); return col; }};
  const {s} = store();
  answer(s, q("Scoring", "A", 0, "l1"), true);
  assert.equal(s.savedLabel(), "Saved on this device");
  assert.equal(await s.connect(Promise.resolve(db), Promise.resolve({id: async () => "u-1"})), true);
  assert.equal(s.attempts("aos").length, 1);
  assert.equal(s.savedLabel(), "Saved to your private record");
  assert.ok([...docs.keys()].some(k => k.startsWith("att-") && docs.get(k).id === "l1"));
  assert.ok(docs.has("profile") && !("attempts" in docs.get("profile")));
  const off = store().s;
  assert.equal(await off.connect(Promise.resolve(null), Promise.resolve(null)), false);
  const failing = {collection: () => ({get: async () => ({docs: []}), doc: () => ({set: async () => { throw new Error("refused"); }})})};
  const f = store().s;
  await f.connect(Promise.resolve(failing), Promise.resolve({id: async () => "u-2"}));
  answer(f, q("Scoring", "A", 0, "l2"), true);
  await new Promise(r => setTimeout(r, 0));
  assert.equal(f.savedLabel(), "Saved on this device · sync failed");
});

test("a challenged answer leaves progress, evidence and recommendations until withdrawn", () => {
  const K = require("../../web/curriculum.js");
  const {s, tick} = store();
  const item = q("Scoring", "Stay or move?", 0);
  const a = answer(s, item, false, {confidence: 90});
  tick(1000);
  assert.equal(s.progress("40k").skills[0].confidentMiss, 1);
  assert.equal(s.dispute("nope", {reason: "rules"}), false);
  assert.equal(s.dispute(a.attemptId, {reason: "missing", note: "Cover was in play"}), true);
  const p = s.progress("40k");
  assert.equal(p.skills.length, 0);
  assert.equal(p.disputed, 1);
  assert.equal(s.disputes("40k")[0].dispute.reason, "missing");
  assert.equal(s.recommend("40k", [item]).find(r => /miss/i.test(r.reason || "")), undefined);
  const mod = K.COURSES["40k"].find(m => m.skills.includes("Scoring"));
  assert.equal(K.evidence(mod, s.attempts("40k")).attempts, 0);
  // Reloading keeps the open challenge.
  const again = W.create({storage: memory(Object.fromEntries([[W.LOCAL_KEY, JSON.stringify(s.record())]])), now: () => 0});
  again.init();
  assert.equal(again.disputes("40k").length, 1);
  assert.equal(s.withdraw(a.attemptId), true);
  assert.equal(s.withdraw(a.attemptId), false);
  assert.equal(s.progress("40k").skills[0].confidentMiss, 1);
  assert.equal(K.evidence(mod, s.attempts("40k")).attempts, 1);
});
