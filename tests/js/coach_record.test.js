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
  const g = s.saveGame({game: "40k", date: s.today(), opponent: "Orks", goal: "Keep a fallback", next: true});
  const f = s.bookmark(g.id, {round: 2, phase: "Charge", did: "Charged the Boyz with the Wraiths", skill: "Roles"});
  r = s.recommend("40k", items);
  assert.equal(r[0].kind, "game");
  assert.ok(r[0].reason.includes(`Follow-up from your game on ${g.date}: Charged the Boyz`));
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
  const blocked = W.create({storage: null});
  blocked.init();
  await blocked.connect(failing, {id: async () => "u-3"});
  assert.equal(blocked.savedLabel(), "Session only · sync failed");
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

function replay(s, game, army) {
  const ref = {sourceHash: "example", gameId: game + "-example", revisionId: "rev-a", mapRevision: "map-b",
    cutoffId: "start", eventId: "move"};
  return s.addAttempt({game, source: "game", skill: "Counterplay", ...s.replayPin(game, ref)}, {army});
}
function cue(s, game, text, army) {
  const a = replay(s, game, army);
  s.revealReplay(a.attemptId);
  s.replayLesson(a.attemptId, text, "fallback");
  return a.attemptId;
}

test("only a revealed cue can be pinned, independently per system and per attempt", () => {
  const {s} = store();
  const first = replay(s, "40k"), id = first.attemptId;
  assert.equal(s.pinLesson("40k", id), false);
  s.revealReplay(id);
  assert.equal(s.pinLesson("40k", id), false);
  s.replayLesson(id, "Check the home marker", "scoring");
  assert.equal(s.pinLesson("aos", id), false);
  assert.equal(s.pinLesson("40k", id), true);
  s.pinnedLesson("40k").replay.eventId = "elsewhere";
  assert.equal(s.pinnedLesson("40k").replay.eventId, "move");
  const aos = cue(s, "aos", "Check priority"), retry = cue(s, "40k", "Name a backup");
  s.pinLesson("aos", aos);
  assert.equal(s.addAttempt(first), null, "no attempt id reuse");
  assert.equal(s.saveGame({game: "40k", next: true, lessonId: aos}), null);
  assert.equal(s.saveGame({game: "40k", lessonId: id}), null);
  assert.equal(s.games().length, 0);
  const g = s.saveGame({game: "40k", next: true, lessonId: retry});
  assert.equal(g.tableLesson.text, "Name a backup");
  assert.equal(s.pinnedLesson("40k").attemptId, id, "another cue does not consume the pin");
  assert.equal(s.pinLesson("40k", null), true);
  assert.equal(s.pinnedLesson("40k"), null);
  assert.equal(s.pinnedLesson("aos").attemptId, aos);
  assert.deepEqual(s.attempts("40k").map(a => a.seen), ["new", "retry"]);
  assert.deepEqual(s.progress("40k").skills, []);
});

test("link the planned game once, preserving its goal, army and both rules contexts", () => {
  const {s} = store();
  const setup = {game: "40k", next: true, goal: "Cover home", opponent: "Orks"};
  const army = s.saveArmy({game: "40k", faction: "Necrons", text: "6 Wraiths"});
  globalThis.IDX = {"40k": {edition: "example", last_update: "first"}};
  try {
    const id = cue(s, "40k", "Keep a scorer", {id: army.id, v: 1});
    s.pinLesson("40k", id);
    const other = s.saveArmy({game: "40k", faction: "Orks", text: "10 Boyz"});
    assert.equal(s.saveGame({...setup, lessonId: id}), null);
    const wrong = s.saveGame(setup);
    assert.equal(s.linkLesson(wrong.id, id), false);
    s.setActive("40k", army.id);
    for (const extra of [{date: "2026-12-13"}, {date: "2026-15-40"}, {result: "loss"}, {goalMet: "unsure"}]) {
      assert.equal(s.saveGame({...setup, ...extra, lessonId: id}), null);
      assert.equal(s.linkLesson(s.saveGame({...setup, ...extra}).id, id), false);
    }
    const older = s.saveGame(setup);
    globalThis.IDX["40k"].last_update = "second";
    const g = s.saveGame(setup);
    assert.equal(s.canLinkLesson(older.id, id), false);
    assert.equal(s.canLinkLesson(g.id, id), true);
    assert.equal(s.linkLesson(g.id, id), true);
    assert.equal(s.linkLesson(g.id, id), false);
    assert.equal(s.pinnedLesson("40k"), null);
    s.setActive("40k", other.id);
    const linked = s.games().find(x => x.id === g.id);
    assert.equal(linked.goal, g.goal);
    assert.equal(linked.opponent, g.opponent);
    assert.deepEqual(linked.army, {id: army.id, v: 1});
    assert.equal(linked.tableLesson.attemptId, id);
    assert.equal(linked.bundle.date, "second");
    assert.equal(s.attempts("40k")[0].bundle.date, "first");
  } finally { delete globalThis.IDX; }
});

test("review opens on the local game date and never derives lesson use from results or goal ratings", () => {
  const {s, tick} = store({}, new Date(2026, 11, 14, 23, 59).getTime());
  const id = cue(s, "aos", "Check the next priority roll");
  s.pinLesson("aos", id);
  assert.equal(s.today(), "2026-12-14");
  const g = s.saveGame({game: "aos", next: true, date: "2026-12-15", lessonId: id});
  assert.equal(s.pinnedLesson("aos"), null);
  assert.equal(s.saveGame({...g, lessonOutcome: "used", result: "win"}), null);
  assert.equal(s.saveGame({...g, lessonNote: "I remembered"}), null);
  assert.equal(s.saveGame({...g, date: s.today(), lessonOutcome: "used"}), null);
  assert.equal(s.games()[0].result, "");
  tick(60000);
  assert.equal(s.today(), "2026-12-15");
  assert.equal(s.saveGame({...g, lessonOutcome: "yes"}), null);
  assert.equal(s.saveGame({...g, result: "win", goalMet: "yes"}).tableLesson.outcome, "");
  for (const lessonOutcome of ["missed", "no-chance", "used", ""]) {
    const row = s.saveGame({...s.games()[0], lessonOutcome, lessonNote: "x".repeat(300)}).tableLesson;
    assert.equal(row.outcome, lessonOutcome);
    assert.equal(row.note.length, 240);
    assert.equal(row.attemptId, id);
  }
  assert.equal(s.attempts("aos").length, 1);
  assert.equal(s.saveGame({game: "aos", next: true, lessonId: id}).tableLesson.outcome, "");
  assert.equal(s.games().length, 2);
});

test("a damaged, mismatched or conflicting lesson backup changes nothing", () => {
  const {s} = store();
  const id = cue(s, "aos", "Protect the flank"), second = cue(s, "aos", "Leave a screen");
  const g = s.saveGame({game: "aos", next: true, lessonId: id});
  s.pinLesson("aos", second);
  const restored = store().s;
  assert.equal(restored.importText(s.exportText()).ok, true);
  const before = restored.record();
  for (const mutate of [
    (x, r) => { delete r.attempts[id]; },
    (x, r) => { r.profile.lessonPins.aos.lesson.ref.eventId = "other"; },
    (x, r) => { r.games[g.id].game = "40k"; },
    x => { x.text = "Wrong text"; },
    x => { x.outcome = "win"; },
    x => { x.note = "x".repeat(241); },
    x => { x.attemptId = second; x.text = "Leave a screen"; x.updated++; },
    ...Object.keys(g.tableLesson.ref).map(k => x => { x.ref[k] = "changed"; })
  ]) {
    const data = JSON.parse(s.exportText());
    mutate(data.record.games[g.id].tableLesson, data.record);
    assert.equal(restored.importText(JSON.stringify(data)).ok, false);
    assert.deepEqual(restored.record(), before);
  }
  const compacted = W.compact(restored.record(), 0);
  const reloaded = store({[W.LOCAL_KEY]: JSON.stringify(compacted)}).s;
  assert.equal(reloaded.pinnedLesson("aos").attemptId, second);
  assert.deepEqual(reloaded.games()[0].tableLesson, g.tableLesson);
  reloaded.eraseAll();
  assert.equal(reloaded.pinnedLesson("aos"), null);
  assert.deepEqual(reloaded.games(), []);
});

test("lesson reports and per-system pins survive stale profiles and private sync", async () => {
  const {s} = store();
  const id = cue(s, "40k", "Check the reply"), alt = cue(s, "aos", "Check reserve timing");
  s.pinLesson("40k", id);
  const g = s.saveGame({game: "40k", next: true});
  const old = JSON.parse(s.exportText());
  s.linkLesson(g.id, id);
  s.saveGame({...g, lessonOutcome: "missed", lessonNote: "Moved too soon"});
  s.pinLesson("aos", alt);
  old.record.profile.updated += 10;
  old.record.games[g.id].updated += 10;
  old.record.games[g.id].result = "draw";
  assert.equal(s.importText(JSON.stringify(old)).ok, true);
  const docs = new Map();
  const db = {collection(path) {
    assert.equal(path, "data/users/test");
    return {get: async () => ({docs: [...docs].map(([id, value]) => ({id, data: () => value}))}),
      doc: id => ({set: async data => docs.set(id, data)})};
  }};
  const user = {id: async () => "test"};
  assert.equal(await s.connect(db, user), true);
  assert.equal([...docs.keys()].at(-1), "profile", "attempts are written before their links");
  const other = store().s;
  assert.equal(await other.connect(db, user), true);
  assert.equal(other.pinnedLesson("40k"), null);
  assert.equal(other.pinnedLesson("aos").attemptId, alt);
  const current = other.games("40k")[0];
  assert.equal(current.result, "draw");
  assert.equal(current.tableLesson.outcome, "missed");
  assert.equal(current.tableLesson.note, "Moved too soon");
});

test("an already open form in another tab cannot relink a game or lose its cue", () => {
  const storage = memory();
  const open = () => { const s = W.create({storage}); s.init(); return s; };
  const one = open();
  const first = cue(one, "aos", "Consider the double turn"), retry = cue(one, "aos", "Keep the screen");
  const played = one.saveGame({game: "aos", next: true});
  const earlier = open();
  one.saveGame({...played, result: "draw"});
  assert.equal(earlier.linkLesson(played.id, first), false);
  const g = one.saveGame({game: "aos", next: true});
  const stale = open();
  assert.equal(one.linkLesson(g.id, first), true);
  assert.equal(stale.linkLesson(g.id, retry), false);
  const next = cue(stale, "40k", "Check control");
  stale.pinLesson("40k", next);
  const draft = stale.games().find(x => x.id === g.id);
  one.saveGame({...g, lessonOutcome: "no-chance", lessonNote: "No push this round"});
  assert.equal(stale.saveGame({...draft, result: "loss", lessonOutcome: "", lessonNote: ""}), null);
  const current = stale.games().find(x => x.id === g.id);
  assert.equal(stale.saveGame({...current, lessonUpdated: draft.tableLesson.updated, lessonOutcome: "used"}), null);
  const restored = open();
  const linked = restored.games().find(x => x.id === g.id);
  assert.equal(linked.tableLesson.attemptId, first);
  assert.equal(linked.tableLesson.outcome, "no-chance");
  assert.equal(linked.tableLesson.note, "No push this round");
  assert.equal(restored.pinnedLesson("40k").attemptId, next);
  one.eraseAll();
  assert.equal(stale.saveGame({...current, lessonOutcome: "used"}), null);
  assert.equal(restored.pinLesson("40k", next), false);
  assert.equal(open().games().length, 0);
  assert.equal(open().attempts("40k").length, 0);
});

test("session-only plans can still be reviewed and backed up", () => {
  const session = W.create({storage: null});
  session.init();
  const id = cue(session, "40k", "Name an alternative");
  assert.equal(session.pinLesson("40k", id), true);
  assert.equal(session.savedLabel(), "Session only");
  const g = session.saveGame({game: "40k", next: true, lessonId: id});
  session.saveGame({...g, lessonOutcome: "used", lessonNote: "Kept a spare unit back"});
  const restored = store().s;
  assert.equal(restored.importText(session.exportText()).ok, true);
  assert.equal(restored.games()[0].tableLesson.outcome, "used");
});

test("practice on a second connected device cannot undo another device's pin or report", async () => {
  const docs = new Map(), writes = [];
  const db = {collection: () => ({
    get: async () => ({docs: [...docs].reverse().map(([id, data]) => ({id, data: () => data}))}),
    doc: id => ({set: async v => { writes.push(id); docs.set(id, v); }, delete: async () => docs.delete(id)})
  })};
  const user = {id: async () => "synthetic"};
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const {s:first, tick} = store(), second = store().s;
  const source = cue(first, "40k", "Leave a scorer");
  const game = first.saveGame({game:"40k", next:true, lessonId:source});
  const next = cue(first, "aos", "Consider priority");
  first.pinLesson("aos",next);
  assert.ok(await first.connect(db,user));
  assert.ok(await second.connect(db,user));
  assert.equal(second.games()[0].tableLesson.outcome,"");
  tick(100);
  first.saveGame({...game,lessonOutcome:"used",lessonNote:"The backup held."});
  first.pinLesson("aos",null);
  await settle();
  writes.length = 0;
  second.addAttempt({game:"aos",source:"drill",skill:"Priority",id:"new",ok:true});
  await settle();
  assert.equal(writes.some(id => /^(table|cue)-/.test(id)),false);
  const fresh = store().s;
  assert.ok(await fresh.connect(db,user));
  assert.equal(fresh.games()[0].tableLesson.outcome,"used");
  assert.equal(fresh.games()[0].tableLesson.note,"The backup held.");
  assert.equal(fresh.pinnedLesson("aos"),null);
  fresh.eraseAll();
  await settle();
  assert.equal(docs.size,0);
});

const detourPin = {sourceHash:"vtt-12",gameId:"40k-vtt-12",revisionId:"rev-1",mapRevision:"original",cutoffId:"start"};
const detourTrial = {mode:"both",dir:7,length:12,bend:-12,budget:6.5,foeIds:["boyz"],friendlyIds:["immortals"]};

test("Detour prompts retain only inputs at the exact frame and never count as attempts", () => {
  const {s,tick} = store();
  const before = s.record(), ref = {...detourPin}, trial = structuredClone(detourTrial);
  const card = s.saveDetour("40k",ref,"wraiths",trial,"  Check the bend  ");
  assert.equal(card.cue,"Check the bend");
  ref.cutoffId = "later";
  trial.foeIds.push("another");
  card.trial.bend = 4;
  s.detours("40k")[0].trial.friendlyIds.pop();
  const original = s.detours("40k",detourPin)[0];
  assert.deepEqual(original.trial,detourTrial);
  assert.deepEqual(original.ref,detourPin);
  assert.deepEqual(Object.keys(original).sort(),["created","cue","game","id","ref","trial","unitId"]);
  tick(100);
  assert.deepEqual(s.saveDetour("40k",detourPin,"wraiths",detourTrial,"Check the bend"), original);
  const last = {...detourPin, cutoffId:"final-score",mapRevision:"map-2"};
  const second = s.saveDetour("40k",last,"wraiths",{...detourTrial,mode:"terrain",foeIds:[],budget:null});
  assert.equal(second.cue,"");
  assert.deepEqual(s.detours("40k",{revisionId:"rev-1"}),[second,original]);
  assert.deepEqual(s.detours("40k",{mapRevision:"original"}),[original]);
  for (const k of Object.keys(last)) assert.deepEqual(s.detours("40k",{...last,[k]:"changed"}),[]);
  assert.deepEqual(s.detours("aos"),[]);
  const aos = {...last,gameId:"aos-vtt-12"};
  for (const change of [
    {mode:"screens",dir:0,bend:12,length:1,budget:24,foeIds:["a","b","c","d","e","f","g","h"]},
    {mode:"allies",foeIds:[],friendlyIds:["skeletons"]},
    {mode:"budget",foeIds:[],friendlyIds:[],budget:.5}
  ]) assert.ok(s.saveDetour("aos",aos,"wolves",{...detourTrial,...change}));
  assert.equal(s.detours("aos").length,3);
  assert.deepEqual({...s.record(),detours:{}},before);
  assert.equal(s.progress("40k").total,0);
  assert.equal(s.progress("aos").total,0);
});

test("Detour validation rejects impossible selections, malformed pins and embedded answers", () => {
  const {s} = store(), before = s.record();
  const save = (trial, ref = detourPin, cue = "", unit = "wraiths") =>
    s.saveDetour("40k",ref,unit,{...detourTrial,...trial},cue);
  for (const bad of [
    {mode:"unknown"},{mode:"terrain"},{mode:"screens",foeIds:[]},{foeIds:[]},
    {mode:"allies",friendlyIds:[],foeIds:[]},{mode:"budget",foeIds:[],friendlyIds:[],budget:null},
    {mode:"budget",foeIds:[]},{dir:8},{dir:-1},{dir:.5},{length:0},{length:13},{length:"1"},
    {bend:-13},{bend:0},{bend:3.5},{budget:NaN},{budget:"8"},{budget:6.25},{budget:0},{budget:24.5},
    {foeIds:"x"},{foeIds:[""]},{foeIds:["x","x"]},{foeIds:["a","b","c","d","e"]},
    {friendlyIds:["a","b","c","d"]},{friendlyIds:["wraiths"]},{friendlyIds:["boyz"]},
    {friendlyIds:null},{foeIds:[null]},{answer:"both"},{revealed:true}
  ]) assert.equal(save(bad), null);
  for (const bad of [{sourceHash:"other"},{gameId:"aos-vtt-12"},{revisionId:""},{mapRevision:null},
      {cutoffId:"all"},{cutoffId:"bad/id"},{eventId:"future"}]) assert.equal(save({}, {...detourPin,...bad}),null);
  for (const cue of [3,"x".repeat(241),null]) assert.equal(save({},detourPin,cue),null);
  for (const id of ["","a/b","x".repeat(65),null]) assert.equal(save({},detourPin,"",id),null);
  assert.equal(s.saveDetour("aos",detourPin,"wolves",detourTrial),null);
  assert.equal(s.removeDetour("__proto__"),false);
  assert.deepEqual(s.record(),before);
});

test("Detour v2 backups and stale tabs preserve cards, reject edits atomically and respect deletion", () => {
  const storage = memory();
  const open = () => { const x = W.create({storage}); x.init(); return x; };
  const s = open(), older = open();
  const first = s.saveDetour("40k",detourPin,"wraiths",detourTrial,"Check this");
  const second = older.saveDetour("40k",detourPin,"wraiths",{...detourTrial,bend:3});
  const saved = open();
  assert.equal(saved.detours("40k").length,2);
  const backup = saved.exportText(), target = store().s;
  const legacy = JSON.parse(backup);
  assert.equal(legacy.record.schema,2);
  delete legacy.record.detours;
  assert.equal(target.importText(JSON.stringify(legacy)).ok,true);
  const before = target.record();
  for (const mutate of [
    row => { row.trial.mode = "screens"; }, row => { row.ref.cutoffId = "other"; },
    row => { row.trial.answer = "neither"; }, row => { row.ref.eventId = "future"; },
    row => { row.created = -1; }, row => { row.cue = "edit"; }, row => { row.unitId = "other"; },
    row => { row.id = second.id; }, row => { row.removed = 2; }, row => { row.grade = "ok"; }
  ]) {
    const copy = JSON.parse(backup);
    mutate(copy.record.detours[first.id]);
    assert.equal(target.importText(JSON.stringify(copy)).ok,false);
    assert.deepEqual(target.record(),before);
  }
  for (let i=0;i<2;i++) assert.ok(target.importText(backup).ok);
  assert.deepEqual(target.detours("40k"),saved.detours("40k"));
  assert.ok(s.removeDetour(first.id));
  assert.equal(s.removeDetour(first.id),false);
  older.saveArmy({game:"40k",faction:"Necrons",text:"6 Wraiths"});
  assert.deepEqual(open().detours("40k"),[second]);
  assert.ok(target.importText(open().exportText()).ok);
  assert.ok(target.importText(backup).ok);
  assert.deepEqual(target.detours("40k"),[second]);
  assert.ok(!target.exportText().includes("Check this"));
  assert.equal(target.saveDetour("40k",detourPin,"wraiths",detourTrial,"Check this").id,first.id);
  assert.equal(target.detours("40k").length,2);
});

test("private Detour documents survive stale profile writes and removal discards the cue", async () => {
  const docs = new Map(), user = {id:async () => "test"};
  const db = {collection(path) {
    assert.equal(path,"data/users/test");
    return {get:async () => ({docs:[...docs].map(([id,data]) => ({id,data:() => data}))}),
      doc:id => ({set:async data => docs.set(id,data),delete:async () => docs.delete(id)})};
  }};
  const first = store().s, stale = store().s, fresh = store().s;
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const card = first.saveDetour("40k",detourPin,"wraiths",detourTrial,"Consider the last base");
  assert.ok(await first.connect(db,user));
  assert.ok(!("detours" in docs.get("profile")));
  assert.deepEqual(docs.get(card.id),card);
  assert.ok(await stale.connect(db,user));
  assert.deepEqual(stale.detours("40k"),[card]);
  first.removeDetour(card.id);
  await settle();
  const next = stale.saveDetour("40k",detourPin,"wraiths",{...detourTrial,bend:1});
  await settle();
  assert.deepEqual(Object.keys(docs.get(card.id)).sort(),["id","removed"]);
  assert.ok(await fresh.connect(db,user));
  assert.deepEqual(fresh.detours("40k"),[next]);
  fresh.eraseAll();
  await settle();
  assert.equal(docs.size,0);
});

test("a Detour remains available for backup when storage is full and retries on another save", () => {
  const storage = memory(), setItem = storage.setItem;
  const s = W.create({storage});
  s.init();
  storage.setItem = () => { throw Error("Full"); };
  const card = s.saveDetour("40k",detourPin,"wraiths",detourTrial);
  assert.equal(s.savedLabel(),"Session only");
  const restored = store().s;
  assert.ok(restored.importText(s.exportText()).ok);
  assert.deepEqual(restored.detours("40k"),[card]);
  storage.setItem = setItem;
  assert.deepEqual(s.saveDetour("40k",detourPin,"wraiths",detourTrial),card);
  assert.equal(s.savedLabel(),"Saved on this device");
  const reopened = W.create({storage});
  reopened.init();
  assert.deepEqual(reopened.detours("40k"),[card]);
});

test("a challenged replay remains in history but stops recommending, pinning and linking the cue", () => {
  const {s} = store(), id = cue(s,"40k","Name a backup");
  const items = [{id:"spare",skill:"Roles",title:"Name the replacement"}];
  assert.equal(s.recommend("40k",items)[0].kind,"replay");
  const linked = s.saveGame({game:"40k",next:true,lessonId:id});
  s.saveGame({...linked,lessonOutcome:"missed"});
  assert.equal(s.recommend("40k",items)[0].kind,"table");
  assert.ok(s.dispute(id,{reason:"missing"}));
  assert.equal(s.recommend("40k",items).some(x => ["table","replay"].includes(x.kind)),false);
  assert.equal(s.pinLesson("40k",id),false);
  assert.equal(s.saveGame({game:"40k",next:true,lessonId:id}),null);
  const other = store().s;
  assert.ok(other.importText(s.exportText()).ok);
  assert.equal(other.games("40k")[0].tableLesson.outcome,"missed");
  assert.ok(other.withdraw(id));
  assert.equal(other.recommend("40k",items)[0].kind,"table");
  assert.ok(other.pinLesson("40k",id));
});

test("a follow-up closes only on a correct answer to a position not seen before", () => {
  const {s, tick} = store();
  const g = s.saveGame({game: "40k", date: "2026-12-10", opponent: "Orks"});
  const f = s.bookmark(g.id, {round: 2, did: "Left home empty", skill: "Scoring"});
  const a = q("Scoring", "Hold home", 0), b = q("Scoring", "Two markers", 0);
  answer(s, a, false);
  let row = s.assignments("40k").find(x => x.id === f.id);
  assert.equal(row.done, null, "a wrong answer leaves the follow-up open");
  assert.deepEqual([row.tries.count, row.tries.last.ok], [1, false]);
  assert.equal(s.recommend("40k", [a, b])[0].kind, "game", "it stays first in the queue");
  tick(60e3);
  answer(s, a, true, {attemptId: "again"});
  row = s.assignments("40k").find(x => x.id === f.id);
  assert.equal(row.done, null, "a correct retry of the same position is practice, not completion");
  assert.equal(row.tries.last.seen, "retry");
  tick(60e3);
  answer(s, b, true);
  row = s.assignments("40k").find(x => x.id === f.id);
  assert.equal(row.done.ok, true, "a correct first answer on a new position closes it");
  assert.equal(s.progress("40k").followUpsDone, 1);
});

test("matching text uses the selected configuration and version, never the first similar roster",()=>{
  const local=memory(), s=W.create({storage:local});
  s.init();
  const list={game:"40k",faction:"Orks",text:"20 Boyz\nWarboss"};
  const a=s.saveArmy({...list,detachments:"Green Tide"});
  s.saveArmy({...list,detachments:"Bully Boyz + Brute Bosses"});
  assert.equal(s.armyFor("40k","Orks",list.text),null);
  const pin=s.armyFor("40k","Orks",list.text,{detachments:"Brute Bosses + Bully Boyz"});
  assert.deepEqual(pin,{id:a.id,v:2});
  assert.equal(s.setActive("40k",a.id,2),true);
  s.addAttempt({game:"40k",source:"drill",id:"pick",skill:"Roles",ok:true},{army:pin});
  const copy=W.create({storage:local});copy.init();
  assert.equal(copy.active("40k").current,2);
  assert.deepEqual(copy.history(a.id).map(x=>x.answers),[0,1]);
  assert.equal(copy.setActive("40k",a.id,77),false);
  assert.equal(copy.setActive("40k",a.id,1),true);
  assert.equal(copy.saveGame({game:"40k",opponent:"Necrons"}).army.v,1);
  assert.deepEqual(copy.history(a.id).map(x=>x.games.length),[1,0]);
});
