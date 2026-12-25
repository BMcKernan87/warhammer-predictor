/* Personal coaching record: practice attempts, which positions have been seen,
 * saved armies with stable unit ids, games, follow-up assignments and backup.
 * The record lives in this browser and, inside the Claude viewer, in the signed-in
 * person's private documents (data/users/<id>/...), so it follows them between
 * devices. No player names, no outside calls. Exposes WHRecord. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const SCHEMA = 2, LOCAL_KEY = "pip-record-v2", FORMAT = "pip-coaching-record";
  // M2: copies of the whole record kept on this device, newest last, so an erase or a bad import can be undone.
  const SNAP_KEY = "pip-record-snapshots-v1", SNAP_KEEP = 5, SNAP_BYTES = 1.5e6;
  const GAMES = ["40k", "aos"];
  const KEEP_DETAIL = 600;            // per system; older attempts keep only their counts and ids
  const DAY = 864e5, DUE_AFTER = 20 * 36e5;
  const str = (x, n = 300) => (typeof x === "string" ? x.trim().slice(0, n) : "");
  const num = x => (Number.isFinite(x) ? x : null);
  const norm = s => String(s || "").toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
  const clone = x => JSON.parse(JSON.stringify(x));
  // Game dates come from a calendar input in the player's local time.
  const day = t => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const gameDate = d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
  let serial = 0;
  const newId = p => p + "-" + (root.crypto?.randomUUID?.() || Date.now().toString(36) + (++serial) + Math.random().toString(36).slice(2, 8));

  function empty() {
    return {schema: SCHEMA, attempts: {}, exposure: {}, armies: {}, opponents: {}, games: {}, assignments: {}, notes: {}, experiments: {}, playbooks: {}, counterplay: {}, branches: {},
      detours: {}, profile: {active: {}, nextGame: {}, updated: 0}, migrated: null};
  }
  // A position family ignores unit names, so renaming units cannot make an old position look new.
  const family = q => [norm(q.skill), norm(q.title), q.variant ? 1 : 0].join("|");
  // Exposure follows the source and the action, independently of a particular
  // extraction or corrected map. The immutable attempt keeps the complete pin.
  function replayKeys(game, ref) {
    const source = JSON.stringify([game, ref.sourceHash || ref.gameId]);
    const revisions = "map-revision:" + source + ":";
    return {id: "map:" + source + ":" + ref.eventId, all: "map:" + source + ":all",
      revisions, revision: revisions + ref.revisionId};
  }
  function validReplay(a) {
    const r = a.replay;
    return isObj(r) && a.source === "game" &&
      (r.guide === undefined || (isObj(r.guide) && Object.keys(r.guide).length === 3 &&
        typeof r.guide.sessionId === "string" && /^guide-[a-zA-Z0-9-]{1,80}$/.test(r.guide.sessionId) &&
        ["holder","bases","resource","stale","screen","place","loss","role","priority","timing"].includes(r.guide.scenarioId) &&
        [1,2,3].includes(r.guide.ordinal) && (r.side === undefined || ["A","B"].includes(r.side)))) &&
      ["sourceHash","gameId","revisionId","eventId","cutoffId"].every(k => str(r[k], 200) && r[k].length <= 200) &&
      (str(r.mapRevision,200) || Number.isInteger(r.mapRevision)) && typeof r.revealed === "boolean" &&
      r.eventId !== "all" && r.eventId !== "start" && r.eventId !== r.cutoffId && a.id === replayKeys(a.game, r).id &&
      (a.lesson == null || (r.revealed && typeof a.lesson === "string" && a.lesson.length <= 240));
  }
  const replayRefKeys = ["sourceHash","gameId","revisionId","mapRevision","cutoffId","eventId"];
  const reference = r => Object.fromEntries(replayRefKeys.map(k => [k, r[k]]));
  const sameRef = (a, b) => replayRefKeys.every(k => a[k] === b[k]);
  const lessonOutcomes = ["", "used", "missed", "no-chance"];
  const tableId = id => typeof id === "string" && /^[a-zA-Z0-9_.:-]{1,120}$/.test(id) && id !== "__proto__";

  // Army exercises are authored drills. Keep their lesson source distinct
  // from the immutable game/map/event references used by replay lessons.
  function validCourse(a) {
    const c = a.course;
    return a.source === "drill" && !a.replay && isObj(c) && c.version === 1 &&
      typeof a.id === "string" && /^field-[a-z]+-[a-z-]+$/.test(a.id) && a.id.length <= 80 &&
      typeof c.family === "string" && /^[a-z-]{1,50}$/.test(c.family) &&
      typeof c.faction === "string" && !!str(c.faction) && c.faction.length <= 80 &&
      (c.unitId == null || tableId(c.unitId)) &&
      Number.isInteger(c.option) && c.option >= 0 && c.option < 6 && typeof a.ok === "boolean" &&
      typeof a.lesson === "string" && !!str(a.lesson) && a.lesson.length <= 240;
  }

  // Keep the exact commitment and its text. A second answer to the same
  // action, even on the same map, is a different lesson.
  function lessonFor(rec, game, id) {
    const a = typeof id === "string" && rec.attempts[id];
    if (a?.course && a.attemptId === id && a.game === game && GAMES.includes(game) && validCourse(a))
      return {attemptId:id, text:a.lesson, ref:{course:a.id, version:a.course.version, family:a.course.family, faction:a.course.faction}};
    if (!a || a.attemptId !== id || a.game !== game || !GAMES.includes(game) ||
        !a.replay?.revealed || !validReplay(a) || !str(a.lesson, 240) ||
        a.replay.gameId !== game + "-" + a.replay.sourceHash || a.replay.cutoffId === "all") return null;
    return {attemptId: id, text: a.lesson, ref: reference(a.replay)};
  }
  function matchesLesson(rec, game, row) {
    const source = lessonFor(rec, game, row?.attemptId);
    if (source?.ref.course) return row.text === source.text && isObj(row.ref) &&
      Object.keys(row.ref).length === 4 && Object.keys(source.ref).every(k => row.ref[k] === source.ref[k]);
    return source && row.text === source.text && isObj(row.ref) &&
      Object.keys(row.ref).length === replayRefKeys.length && sameRef(row.ref, source.ref);
  }
  function compatibleArmy(rec, g, lesson) {
    if (lesson.ref?.course && g.army && norm(rec.armies[g.army.id]?.faction) !== norm(lesson.ref.faction)) return false;
    const army = rec.attempts[lesson.attemptId].army;
    return !army || !g.army || army.id === g.army.id;
  }
  function validLessons(rec) {
    const pins = rec.profile.lessonPins;
    if (pins !== undefined && (!isObj(pins) || Object.entries(pins).some(([game, pin]) =>
      !GAMES.includes(game) || !Number.isSafeInteger(pin?.updated) ||
      (pin.lesson !== null && !matchesLesson(rec, game, pin.lesson))))) return false;
    for (const [id, g] of Object.entries(rec.games)) {
      const row = g?.tableLesson;
      if (row === undefined) continue;
      if (g.id !== id || !tableId(id) || !gameDate(g.date) || !matchesLesson(rec, g.game, row) ||
          !compatibleArmy(rec, g, row) || !Number.isSafeInteger(row.updated) ||
          !lessonOutcomes.includes(row.outcome) || typeof row.note !== "string" || row.note.length > 240) return false;
    }
    return true;
  }
  function makeBranch(game, ref, plan, created) {
    if (!GAMES.includes(game) || !Number.isSafeInteger(created) || created < 0 ||
        !replayRefKeys.every(k => typeof ref?.[k] === "string" && /^[a-zA-Z0-9_.:-]{1,200}$/.test(ref[k])) ||
        ref.gameId !== game + "-" + ref.sourceHash || ref.cutoffId === ref.eventId ||
        ref.cutoffId === "all" || ["start","all"].includes(ref.eventId)) {
      throw new Error("The alternative needs a game, source revision, map revision and decision cutoff.");
    }
    const pin = reference(ref);
    const branches = node ? require("./game_branch.js") : root.WHGameBranch;
    const records = node ? require("./game_record.js") : root.WHGameRecord;
    const input = branches.normalizePlan(plan,game);
    const id = "branch-" + records.fingerprint([game,pin,input]);
    return {id, game, ref:pin, plan:input, created};
  }
  function readBranch(id, raw) {
    try {
      const branch = makeBranch(raw.game, raw.ref, raw.plan, raw.created);
      if (raw.id === id && branch.id === id) return branch;
    } catch (_) { /* Rejected before changing any history. */ }
    return null;
  }
  // Separate devices may save the same inputs. Use the first creation time,
  // and keep each distinct plan in a separate immutable private document.
  function mergeBranches(into, incoming) {
    for (const [id, raw] of Object.entries(incoming || {})) {
      const row = readBranch(id, raw);
      if (row && (!into[id] || row.created < into[id].created)) into[id] = row;
    }
  }

  // A Detour is a prompt at the current frame, even at deployment or after
  // the final action. There is no target event, response or graded attempt.
  const detourRefKeys = replayRefKeys.filter(k => k !== "eventId");
  const trialKeys = ["mode","dir","length","bend","budget","foeIds","friendlyIds"];
  const exactKeys = (x, keys) => isObj(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x,k));
  const validTime = t => Number.isSafeInteger(t) && t >= 0 && t <= 8640000000000000;
  function detourId(game, ref, unitId, trial, cue) {
    if (!GAMES.includes(game) || !exactKeys(ref, detourRefKeys) ||
        !detourRefKeys.every(k => typeof ref[k] === "string" && /^[a-zA-Z0-9_.:-]{1,200}$/.test(ref[k])) ||
        ref.gameId !== game + "-" + ref.sourceHash || ref.cutoffId === "all" ||
        typeof cue !== "string" || cue !== str(cue,240) || !exactKeys(trial, trialKeys)) return null;
    const {mode, dir, length, bend, budget, foeIds, friendlyIds} = trial;
    const max = game === "40k" ? 4 : 8; // coach-replay v1 units per side
    if (!["terrain","screens","both","allies","budget"].includes(mode) ||
        !Number.isInteger(dir) || dir < 0 || dir > 7 || !Number.isInteger(length) || length < 1 || length > 12 ||
        !Number.isInteger(bend) || !bend || Math.abs(bend) > 12 ||
        (budget !== null && !(Number.isFinite(budget) && budget >= .5 && budget <= 24 && Number.isInteger(budget*2))) ||
        !Array.isArray(foeIds) || foeIds.length > max || !Array.isArray(friendlyIds) || friendlyIds.length >= max ||
        (mode === "screens" || mode === "both") !== !!foeIds.length || (mode === "allies" && !friendlyIds.length) ||
        (mode === "budget" && (budget === null || friendlyIds.length))) return null;
    const ids = [unitId,...foeIds,...friendlyIds];
    if (new Set(ids).size !== ids.length || !ids.every(id => typeof id === "string" && /^[a-zA-Z0-9_.:-]{1,64}$/.test(id))) return null;
    const records = node ? require("./game_record.js") : root.WHGameRecord;
    return records && "detour-" + records.fingerprint([game,ref,unitId,trial,cue]);
  }
  function validDetour(id, row) {
    if (row?.id !== id || !/^detour-[a-z0-9]{1,7}-[a-z0-9]{1,7}$/.test(id)) return false;
    // A deletion retains only the opaque key and time, so stale tabs or
    // private records cannot silently bring the cue back.
    if (exactKeys(row, ["id","removed"])) return validTime(row.removed);
    return exactKeys(row, ["id","game","ref","unitId","trial","cue","created"]) && validTime(row.created) &&
      id === detourId(row.game, row.ref, row.unitId, row.trial, row.cue);
  }
  function pinnedRows(rows, allowed, game, ref) {
    const keys = ref && allowed.filter(k => Object.hasOwn(ref,k));
    if (!GAMES.includes(game) || (ref && !keys.length)) return [];
    return Object.values(rows).filter(row => row.game === game &&
      (!keys || keys.every(k => row.ref[k] === ref[k])))
      .sort((a,b) => b.created - a.created || a.id.localeCompare(b.id)).map(clone);
  }
  function bundle(game, idx = typeof IDX !== "undefined" ? IDX : root.IDX) {
    const g = idx?.[game];
    if (!g) return null;
    return {game, edition: str(g.edition, 20) || null, date: str(String(g.last_update || ""), 30) || null,
      sha: str(String(g.snapshot_sha256 || ""), 12) || null};
  }

  // ---------- armies: stable ids that survive reordering and renaming ----------
  function parseLines(text) {
    return String(text || "").split(/\r?\n/).map(l => l.replace(/^[\s•*\-–]+/, "").trim()).filter(Boolean).slice(0, 200)
      .map(line => ({line: line.slice(0, 200), key: norm(line),
        name: norm(line.replace(/\(.*?\)|\[.*?\]/g, "").replace(/^\d+\s*x?\s+/i, "").replace(/\s*[-–—·]?\s*\d+\s*(pts|points)\b.*$/i, ""))}));
  }
  function assignIds(prev, entries, make = () => newId("u")) {
    const free = (prev || []).map(u => ({...u, used: false}));
    const out = entries.map(e => ({...e, uid: null}));
    for (const pass of ["key", "name"]) for (const e of out) {
      if (e.uid) continue;
      const hit = free.find(u => !u.used && u[pass] && u[pass] === e[pass]);
      if (hit) { hit.used = true; e.uid = hit.uid; }
    }
    for (const e of out) if (!e.uid) e.uid = make();
    return out.map(({uid, line, key, name}) => ({uid, line, key, name}));
  }

  // ---------- merge and validation ----------
  const newer = (a, b) => (b && (!a || (b.updated || 0) > (a.updated || 0)) ? b : a);
  function mergeChallenge(kept,x,y) {
    const time = row => row.dispute?.closed ?? row.dispute?.at ?? -1;
    const latest = time(x) > time(y) ? x : y;
    if (latest.dispute) kept.dispute = clone(latest.dispute);
  }

  // Two devices can both open a previously unseen board while offline.
  // Retain both commitments. Credit one opening, independent of import order.
  function reconcileOpenings(rec) {
    const firstRevision = new Map();
    const rows = Object.values(rec.attempts).filter(a => a.course || a.replay)
      .sort((a,b) => a.at - b.at || a.attemptId.localeCompare(b.attemptId));
    const first = (k,a) => {
      const old = rec.exposure[k];
      if (!old || a.at < old.first) rec.exposure[k] = {first:a.at,attemptId:a.attemptId};
      return rec.exposure[k].attemptId === a.attemptId;
    };
    for (const a of rows) {
      const initial = first("id:" + a.id,a);
      if (a.replay) {
        const {revisions,revision} = replayKeys(a.game,a.replay);
        rec.exposure[revision] ||= {first:a.at};
        if (!firstRevision.has(revisions)) firstRevision.set(revisions,revision);
        if (a.seen === "new" && firstRevision.get(revisions) !== revision) a.seen = "viewed";
      } else if (a.family && !first("f:" + a.family,a) && a.seen === "new") {
        a.seen = "familiar";
      }
      if (!initial && ["new","viewed","familiar"].includes(a.seen)) {
        a.seen = "retry";
        a.retry = true;
      }
    }
  }
  // Two records can hold different lists under the same army id and version number (two devices,
  // or an old backup). Neither is dropped: the incoming one becomes a new version, matched by content
  // so a repeated import or sync does not add it twice, and the incoming record's references to it
  // (attempts, games, playbooks) move with it. report.armyVersions lists each one kept this way.
  const sameVersion = (x, y) => x.text === y.text && (x.detachments || "") === (y.detachments || "");
  function remapArmies(out, b, report) {
    const moved = {};
    for (const [id, x] of Object.entries(b.armies || {})) {
      const y = out.armies[id];
      if (!y || !Array.isArray(x.versions)) continue;
      let top = Math.max(0, ...y.versions.map(v => v.v), ...x.versions.map(v => v.v));
      for (const v of x.versions) {
        const here = y.versions.find(w => w.v === v.v);
        if (!here || sameVersion(here, v)) continue;
        const match = y.versions.find(w => sameVersion(w, v));
        const to = match ? match.v : ++top;
        (moved[id] ||= {})[v.v] = to;
        if (!match) report?.armyVersions?.push({army: id, name: y.name || x.name || y.faction, from: v.v, to});
      }
    }
    if (!Object.keys(moved).length) return b;
    const nb = clone(b), fix = ref => { const to = ref && moved[ref.id]?.[ref.v]; if (to !== undefined) ref.v = to; };
    for (const kind of ["attempts", "games", "playbooks"]) for (const row of Object.values(nb[kind] || {})) fix(row?.army);
    for (const [game, id] of Object.entries(nb.profile?.active || {})) {
      const to = moved[id]?.[nb.profile.activeVersion?.[game]];
      if (to !== undefined) nb.profile.activeVersion[game] = to;
    }
    for (const [id, map] of Object.entries(moved)) {
      const x = nb.armies[id], y = out.armies[id], taken = new Set();
      x.versions = x.versions.map(v => {
        if (map[v.v] === undefined) return v;
        const to = map[v.v];
        // a version that already exists here by content needs no copy
        if (y.versions.some(w => w.v === to) || taken.has(to)) return null;
        taken.add(to);
        return {...v, v: to, mergedFrom: {v: v.v, saved: v.saved ?? null}};
      }).filter(Boolean);
    }
    return nb;
  }
  function merge(a, b, report) {
    const out = clone(a || empty());
    if (!b) return out;
    b = remapArmies(out, b, report);
    out.branches ||= {};
    mergeBranches(out.branches, b.branches);
    out.detours ||= {};
    for (const [id, row] of Object.entries(b.detours || {})) {
      const old = out.detours[id];
      if (!old || (row.removed ?? row.created) > (old.removed ?? old.created) ||
          (row.removed != null && row.removed === old.created)) out.detours[id] = clone(row);
    }
    for (const [id, x] of Object.entries(b.attempts || {})) {
      const y = out.attempts[id];
      if (y && (x.course || y.course)) {
        if (!x.course || !y.course || x.id !== y.id || x.game !== y.game || x.lesson !== y.lesson ||
            ["version","family","faction","option"].some(k => x.course[k] !== y.course[k]))
          throw Error("Conflicting army exercise.");
        const kept = y.compact && !x.compact ? clone(x) : y;
        mergeChallenge(kept,x,y);
        out.attempts[id] = kept;
        continue;
      }
      if (x.replay && y?.replay) {
        // An AI review may arrive independently of the local reveal or lesson.
        // Merge only those one-way transitions for the very same commitment.
        if (x.id !== y.id || !sameRef(x.replay, y.replay)) continue;
        const a = y.compact && !x.compact ? clone(x) : y;
        mergeChallenge(a,x,y);
        a.replay.revealed = !!(x.replay.revealed || y.replay.revealed);
        if (!a.review && x.review) a.review = clone(x.review);
        const lesson = y.lesson ? y : x;
        if (lesson.lesson) Object.assign(a, {lesson: lesson.lesson, gap: lesson.gap, ok: lesson.ok});
        out.attempts[id] = a;
        continue;
      }
      if (!y || (!y.review && x.review) || (y.compact && !x.compact)) out.attempts[id] = clone(x);
    }
    for (const [k, x] of Object.entries(b.exposure || {})) {
      const y = out.exposure[k];
      if (!y || x.first < y.first || (x.first === y.first && typeof x.attemptId === "string" &&
          typeof y.attemptId === "string" && x.attemptId.localeCompare(y.attemptId) < 0))
        out.exposure[k] = clone(x);
    }
    // An attempt and its profile sync independently. An interrupted profile
    // write must not make an existing attempt count as a new decision.
    reconcileOpenings(out);
    for (const [id, x] of Object.entries(b.armies || {})) {
      const y = out.armies[id];
      if (!y) { out.armies[id] = clone(x); continue; }
      const versions = new Map(y.versions.map(v => [v.v, v]));
      for (const v of x.versions || []) if (!versions.has(v.v)) versions.set(v.v, clone(v));
      out.armies[id] = {...clone(newer(y, x)), versions: [...versions.values()].sort((p, q) => p.v - q.v)};
    }
    out.opponents = out.opponents || {};
    out.notes = out.notes || {}; out.experiments = out.experiments || {}; out.playbooks = out.playbooks || {}; out.counterplay = out.counterplay || {};
    for (const kind of ["assignments", "notes", "experiments", "playbooks", "counterplay", "opponents"]) for (const [id, x] of Object.entries(b[kind] || {}))
      out[kind][id] = clone(newer(out[kind][id], x));
    // A newer result or bookmark from another device cannot erase a review,
    // or silently move it to a different attempt.
    for (const [id, x] of Object.entries(b.games || {})) {
      const y = out.games[id], old = y?.tableLesson, incoming = x.tableLesson;
      if (y && (old || incoming) && (x.game !== y.game || x.date !== y.date ||
          (old && incoming && old.attemptId !== incoming.attemptId))) throw Error("Conflicting game or lesson.");
      const g = out.games[id] = clone(newer(y, x));
      // the plan copied when the game began is never lost to a newer edit from another device
      const plans = [y?.plan, x.plan].filter(Boolean).sort((p, q) => (p.late === true) - (q.late === true) || p.at - q.at);
      if (plans.length) g.plan = clone(plans[0]);
      if (y?.bundle || x.bundle) g.bundle = clone(y?.bundle || x.bundle);
      if (old || incoming) g.tableLesson = clone(newer(old, incoming));
    }
    const profile = clone(newer(out.profile, b.profile || null) || out.profile);
    // Pending choices (including explicit clears) sync independently per system.
    for (const game of GAMES) {
      const pin = newer(out.profile.lessonPins?.[game], b.profile?.lessonPins?.[game]);
      if (pin) (profile.lessonPins ||= {})[game] = clone(pin);
    }
    out.profile = profile;
    if (!validLessons(out)) throw Error("The linked replay lesson is unavailable or changed.");
    if (!out.migrated && b.migrated) out.migrated = clone(b.migrated);
    return out;
  }
  const isObj = x => x && typeof x === "object" && !Array.isArray(x);
  function validate(rec) {
    if (!isObj(rec) || rec.schema !== SCHEMA) return {ok: false, error: "This is not a version " + SCHEMA + " coaching record."};
    for (const k of ["attempts", "exposure", "armies", "games", "assignments", "profile"])
      if (!isObj(rec[k])) return {ok: false, error: "The record is missing " + k + "."};
    for (const [id, a] of Object.entries(rec.attempts)) {
      if (!isObj(a) || a.attemptId !== id || !GAMES.includes(a.game) || typeof a.skill !== "string" || !Number.isFinite(a.at))
        return {ok: false, error: "An attempt is damaged (" + str(id, 40) + ")."};
      if (a.replay != null && !validReplay(a)) return {ok: false, error: "A replay reference is damaged."};
      if (a.course != null && !validCourse(a)) return {ok:false, error:"An army exercise is damaged."};
    }
    for (const [id, a] of Object.entries(rec.armies))
      if (!isObj(a) || a.id !== id || !GAMES.includes(a.game) || !Array.isArray(a.versions) || !a.versions.length)
        return {ok: false, error: "A saved army is damaged."};
    for (const x of Object.values(rec.exposure)) if (!isObj(x) || !Number.isFinite(x.first)) return {ok: false, error: "The seen-positions list is damaged."};
    if (rec.notes !== undefined && (!isObj(rec.notes) || Object.values(rec.notes).some(n => !isObj(n) || typeof n.text !== "string"))) return {ok: false, error: "The unit notes are damaged."};
    if (rec.opponents !== undefined && (!isObj(rec.opponents) || Object.entries(rec.opponents).some(([id, o]) =>
      !isObj(o) || o.id !== id || !GAMES.includes(o.game) || !str(o.faction, 80) || !str(o.name, 80) ||
      !Number.isSafeInteger(o.v) || o.v < 1 || !str(o.text, 20000) || typeof o.detachments !== "string")))
      return {ok: false, error: "A saved opponent version is damaged."};
    for (const k of ["experiments", "playbooks"])
      if (rec[k] !== undefined && (!isObj(rec[k]) || Object.entries(rec[k]).some(([id, x]) => !isObj(x) || x.id !== id || !GAMES.includes(x.game))))
        return {ok: false, error: "The saved " + (k === "experiments" ? "list experiments are" : "playbooks are") + " damaged."};
    if (rec.counterplay !== undefined && (!isObj(rec.counterplay) ||
        Object.entries(rec.counterplay).some(([k, x]) => !isObj(x) || x.key !== k || !GAMES.includes(x.game) || !isObj(x.answers))))
      return {ok: false, error: "The saved counterplay answers are damaged."};
    if (rec.branches !== undefined && (!isObj(rec.branches) ||
        Object.entries(rec.branches).some(([id,row]) => !readBranch(id,row))))
      return {ok:false, error:"A saved alternative or its replay reference is damaged."};
    if (rec.detours !== undefined && (!isObj(rec.detours) ||
        Object.entries(rec.detours).some(([id,row]) => !validDetour(id,row))))
      return {ok:false, error:"A saved Detour or its replay reference is damaged."};
    if (!validLessons(rec)) return {ok:false, error:"A replay lesson or its link to a game is damaged."};
    return {ok: true};
  }
  function compact(rec, keep = KEEP_DETAIL) {
    for (const game of GAMES) {
      const rows = Object.values(rec.attempts).filter(a => a.game === game && !a.compact).sort((a, b) => a.at - b.at);
      for (const a of rows.slice(0, Math.max(0, rows.length - keep))) {
        for (const k of ["position", "choice", "reason", "feasibility", "reply", "fallback", "checks", "review"]) delete a[k];
        a.compact = true;
      }
    }
    return rec;
  }

  // ---------- recommendations ----------
  const lc = s => String(s || "").toLowerCase();
  const NEAR = {priority: "counterplay", counterplay: "priority", denial: "scoring", timing: "delivery", trading: "delivery", resources: "timing"};
  // An open challenge takes an answer out of progress, evidence and recommendations.
  const disputed = a => isObj(a && a.dispute) && a.dispute.status === "open";
  // Only a first answer on a position the record knows was new settles a miss or a follow-up.
  // A dispute suspends the original evidence. Withdrawal can reveal it once, without
  // duplicating history or displacing another answer that settled the assignment.
  const credit = (rec,a) => a.done && !disputed(rec.attempts[a.done.attemptId]) ? a.done : null;
  const confirmedNew = a => a.seen === "new" && !a.retry && !a.legacy;
  function recommend(rec, game, items, now = Date.now(), limit = 6, opts = {}) {
    const army = opts.army, version = army?.versions?.find(v => v.v === army.current);
    const current = a => !version || a?.army?.id === army.id && a.army.v === version.v;
    const here = new Set((version?.units || []).map(u => u.name));
    const removed = version ? new Set(army.versions.flatMap(v => v.units || []).map(u => u.name).filter(n => n && !here.has(n))) : new Set();
    const words = s => " " + norm(s).replace(/[^\p{L}\p{N}]+/gu," ") + " ";
    const available = q => {
      if (!removed.size) return true;
      const text = words([q.title,q.scene,q.question,q.unit,q.requiresUnit].join(" "));
      return ![...removed].some(n => text.includes(words(n)));
    };
    const rows = Object.values(rec.attempts).filter(a => current(a) && a.game === game && a.source === "drill" && !a.focus && typeof a.ok === "boolean" && !disputed(a)).sort((a, b) => a.at - b.at);
    const seenId = new Set(Object.values(rec.attempts).filter(a => a.game === game).map(a => a.id));
    const fam = items.map(q => family(q));
    const out = [], taken = new Set();
    const push = (i, kind, reason) => { if (i >= 0 && available(items[i]) && !taken.has(i) && out.length < limit) { taken.add(i); out.push({index: i, kind, reason}); } };
    const bySkill = (skill, avoidId) => {
      const s = lc(skill), alt = NEAR[s];
      const pick = test => items.findIndex((q, i) => !taken.has(i) && available(q) && !q.focus && test(lc(q.skill)) && q.id !== avoidId && !seenId.has(q.id));
      let i = pick(x => x === s);
      if (i < 0) i = items.findIndex((q, j) => !taken.has(j) && available(q) && !q.focus && lc(q.skill) === s && q.id !== avoidId);
      if (i < 0 && alt && !items.some(q => lc(q.skill) === s)) i = pick(x => x === alt);
      return i;
    };
    const laterOk = r => rows.some(x => x !== r && x.at >= r.at && rows.indexOf(x) > rows.indexOf(r) && x.ok && confirmedNew(x) && lc(x.skill) === lc(r.skill));
    // 1. Follow-ups from a recorded game come first.
    for (const a of Object.values(rec.assignments).filter(a => a.game === game && !credit(rec,a)).sort((a, b) => a.created - b.created)) {
      const g = rec.games[a.gameId];
      if (g?.army && !current(g)) continue;
      push(bySkill(a.skill), "game", "Follow-up from your game" + (g?.date ? " on " + g.date : "") + ": " + (str(a.note, 120) || a.skill) + ".");
    }
    // A self-reported gap can suggest an exercise, without creating a game
    // result, grading this decision or counting it towards tabletop evidence.
    const skills = {scoring:"Scoring", feasibility:"Timing", counterplay:game === "aos" ? "Priority" : "Counterplay", fallback:game === "aos" ? "Trading" : "Roles"};
    // A missed cue can bring back a previously practised skill. Ignore games
    // without an opportunity and consider only the latest report per cue.
    const reports = new Map();
    for (const g of Object.values(rec.games)) {
      const cue = g.tableLesson;
      if (g.game !== game || !current(g) || !["used","missed"].includes(cue?.outcome) || g.date > day(now)) continue;
      const previous = reports.get(cue.attemptId);
      if (!previous || g.date > previous.date || (g.date === previous.date && g.created > previous.created))
        reports.set(cue.attemptId, g);
    }
    const needsPractice = (a, since) => a?.replay && !disputed(a) && Object.hasOwn(skills, a.gap) &&
      !rows.some(r => r.at > since && r.ok && confirmedNew(r) && r.skill === skills[a.gap]);
    const missed = [...reports.values()].filter(g => g.tableLesson.outcome === "missed")
      .sort((a,b) => b.tableLesson.updated - a.tableLesson.updated)
      .find(g => needsPractice(rec.attempts[g.tableLesson.attemptId], g.tableLesson.updated));
    const follow = missed && rec.attempts[missed.tableLesson.attemptId];
    if (follow) push(bySkill(skills[follow.gap]), "table", "You marked this cue missed on " + missed.date + " · " + str(follow.lesson, 160));
    const replay = Object.values(rec.attempts).filter(a => current(a) && a.game === game && a.replay && Object.hasOwn(skills, a.gap))
      .sort((a,b) => b.at - a.at).find(a => a.gap !== follow?.gap && needsPractice(a,a.at));
    if (replay) push(bySkill(skills[replay.gap]), "replay", "Your replay lesson · " + str(replay.lesson, 160));
    // 1b. Skills your evidence points to (web/skill_profile.js), each with its rule.
    for (const f of Array.isArray(opts.focus) ? opts.focus : [])
      if (f && str(f.skill, 60)) push(bySkill(f.skill), "pattern", str(f.why, 80) + " · " + str(f.skill, 60) + ". " + str(f.rule, 200));
    // 2. Confident misses, then 3. misses whose revisit is due.
    const misses = rows.filter(r => !r.ok && !laterOk(r)).reverse();
    for (const r of misses.filter(r => (r.confidence ?? 0) >= 75))
      push(bySkill(r.skill, r.id), "confident", "You were " + r.confidence + "% sure and missed “" + (r.title || r.skill) + "” on " + day(r.at) + ".");
    for (const r of misses.filter(r => now - r.at >= DUE_AFTER))
      push(bySkill(r.skill, r.id), "due", "You missed “" + (r.title || r.skill) + "” on " + day(r.at) + ". A revisit is due.");
    // 4. A solved first position earns its changed fact after a delay.
    for (const r of rows.filter(r => r.ok && confirmedNew(r) && !r.variant && now - r.at >= DUE_AFTER).reverse()) {
      const want = [norm(r.skill), norm(r.title), 1].join("|");
      if (rec.exposure["f:" + want]) continue;
      push(fam.indexOf(want), "variant", "You solved “" + (r.title || r.skill) + "” on " + day(r.at) + ". Try it with one fact changed.");
    }
    // 5. Before a game, the least practised skill.
    const next = rec.profile.nextGame?.[game];
    if (next?.date && next.date >= day(now)) {
      const counts = new Map(items.filter(q => !q.focus).map(q => [lc(q.skill), 0]));
      for (const r of rows) if (counts.has(lc(r.skill))) counts.set(lc(r.skill), counts.get(lc(r.skill)) + 1);
      const [skill, n] = [...counts].sort((a, b) => a[1] - b[1])[0] || [];
      if (skill) push(bySkill(skill), "next-game", "Your next game is on " + next.date + ". You have practised " + items.find(q => lc(q.skill) === skill).skill + " " + n + (n === 1 ? " time." : " times."));
    }
    // 6. Position types never seen, then 7. the least recent skill.
    fam.forEach((f, i) => { if (!items[i].focus && !seenId.has(items[i].id) && !rec.exposure["f:" + f]) push(i, "new", "New position type: " + items[i].skill + (items[i].variant ? " with a changed fact." : ".")); });
    const last = new Map();
    for (const r of rows) last.set(lc(r.skill), r.at);
    items.map((q, i) => [i, last.get(lc(q.skill)) ?? 0]).filter(([i]) => !items[i].focus).sort((a, b) => a[1] - b[1])
      .forEach(([i]) => push(i, "fresh", "Keep " + items[i].skill + " fresh. Last practised " + (last.get(lc(items[i].skill)) ? day(last.get(lc(items[i].skill))) : "never") + "."));
    return out;
  }

  // ---------- progress: counts with denominators, never a rating ----------
  function progress(rec, game) {
    const all = Object.values(rec.attempts).filter(a => a.game === game);
    const drills = all.filter(a => a.source === "drill" && !a.focus && typeof a.ok === "boolean" && !disputed(a));
    const skills = new Map();
    const tally = () => ({newOk: 0, newN: 0, famOk: 0, famN: 0, retries: 0, confidentMiss: 0, legacyOk: 0, legacyN: 0, unknownOk: 0, unknownN: 0});
    for (const a of drills) {
      const t = skills.get(a.skill) || tally();
      skills.set(a.skill, t);
      if (a.legacy) { t.legacyN++; if (a.ok) t.legacyOk++; continue; }
      if (a.seen === "retry") t.retries++;
      else if (a.seen === "familiar") { t.famN++; if (a.ok) t.famOk++; }
      else if (a.seen === "new") { t.newN++; if (a.ok) t.newOk++; }
      else { t.unknownN++; if (a.ok) t.unknownOk++; } // nothing says whether the position was new
      if (!a.ok && (a.confidence ?? 0) >= 75) t.confidentMiss++;
    }
    const games = Object.values(rec.games).filter(g => g.game === game);
    return {skills: [...skills].map(([skill, t]) => ({skill, ...t})).sort((a, b) => a.skill.localeCompare(b.skill)),
      total: all.length, disputed: all.filter(disputed).length, legacy: all.filter(a => a.legacy).length, compacted: all.filter(a => a.compact).length,
      games: games.length, goals: games.filter(g => g.goal).length,
      goalsMet: games.filter(g => g.goalMet === "yes").length, goalsRated: games.filter(g => g.goalMet && g.goalMet !== "unsure").length,
      bookmarks: games.reduce((n, g) => n + (g.bookmarks?.length || 0), 0),
      followUps: Object.values(rec.assignments).filter(a => a.game === game).length,
      followUpsDone: Object.values(rec.assignments).filter(a => a.game === game && credit(rec,a)).length};
  }

  // ---------- the store ----------
  // one key for a set of detachments, whatever order they were picked in
  const detKey = d => String(d || "").split(/\s*\+\s*/).map(norm).filter(Boolean).sort().join("+");
  function create(opts = {}) {
    const now = opts.now || (() => Date.now());
    let rec = empty(), storage = opts.storage === undefined ? (() => { try { return root.localStorage; } catch (_) { return null; } })() : opts.storage;
    let remote = null, remoteState = "off", lastSync = null, localSaved = false;
    const dirty = new Set(), deleted = new Set();
    // The version you train with; a missing or removed choice falls back to the latest.
    function activeVersion(game) {
      const army = rec.armies[rec.profile.active?.[game]], v = rec.profile.activeVersion?.[game];
      return (army?.versions.find(x => x.v === v) || army?.versions.at(-1))?.v;
    }
    const listeners = new Set();
    const notify = () => { listeners.forEach(f => { try { f(); } catch (_) {} }); if (root.dispatchEvent && typeof root.Event === "function") root.dispatchEvent(new root.Event("pip-record")); };

    // A second tab can add a cue to a plan while its form is still open.
    // Check for that change before linking and before overwriting storage.
    let lastLocal = null;
    function refreshLocal() {
      let value;
      try { value = storage?.getItem(LOCAL_KEY); } catch (_) { return true; }
      if (!value || value === lastLocal) return true;
      try {
        const data = JSON.parse(value);
        if (data?.migrated?.erased && (!rec.migrated?.erased || data.migrated.resetId !== rec.migrated.resetId)) {
          // Another tab erased the record. Discard its stale form submission
          // and any queued writes from before that reset.
          if (!validate(data).ok) return false;
          rec = merge(empty(), data);
          dirty.clear(); deleted.clear();
          lastLocal = value; localSaved = true;
          return false;
        }
        // Another tab may have opened a board without committing or pinning.
        // Preserve its exposure and any later commitments on the next write.
        if (data?.profile?.lessonPins || Object.keys(data?.games || {}).length || Object.keys(data?.detours || {}).length ||
            Object.values(data?.exposure || {}).some(x => x?.opening) || Object.values(data?.attempts || {}).some(a => a?.course)) {
          if (!validate(data).ok) return false;
          const merged = merge(rec, data);
          for (const a of Object.values(merged.attempts))
            if (a.lesson && !rec.attempts[a.attemptId]?.lesson) dirty.add("att:" + a.attemptId);
          rec = compact(merged);
        } else mergeBranches(rec.branches, data?.branches);
        lastLocal = value;
        return true;
      } catch (_) { return false; }
    }
    function writeLocal(reset = false) {
      localSaved = false;
      if (!storage || (!reset && !refreshLocal())) return false;
      try {
        const value = JSON.stringify(rec);
        try { storage.setItem(LOCAL_KEY, value); }
        catch (e) {
          // The record comes first: when storage is full, give up the older copies (M2) and try once more.
          if (storage.getItem(SNAP_KEY) == null) throw e;
          storage.removeItem(SNAP_KEY); storage.setItem(LOCAL_KEY, value);
        }
        lastLocal = value;
        localSaved = true;
      } catch (_) {}
      return localSaved;
    }
    function loadLocal() {
      if (!storage) return;
      try {
        const value = storage.getItem(LOCAL_KEY), data = JSON.parse(value);
        if (data && validate(data).ok) { rec = merge(empty(), data); lastLocal = value; localSaved = true; }
      } catch (_) {}
    }
    // Copy older per-system practice history once. It keeps its own label and cannot
    // certify that a position is unseen, because it never recorded position families.
    function migrateLegacy() {
      if (!storage || rec.migrated) return 0;
      let n = 0;
      for (const game of GAMES) {
        let rows = [];
        try { rows = JSON.parse(storage.getItem("pip-practice-v1-" + game)) || []; } catch (_) { rows = []; }
        for (const r of Array.isArray(rows) ? rows : []) {
          if (!r || r.game !== game || typeof r.id !== "string" || typeof r.skill !== "string" || !Number.isFinite(r.at)) continue;
          const attemptId = typeof r.attemptId === "string" && r.attemptId ? r.attemptId : "legacy-" + game + "-" + r.at + "-" + n;
          if (rec.attempts[attemptId]) continue;
          rec.attempts[attemptId] = {...clone(r), attemptId, legacy: true, seen: "legacy", bundle: null};
          if (!rec.exposure["id:" + r.id]) rec.exposure["id:" + r.id] = {first: r.at, attemptId, legacy: true};
          dirty.add("att:" + attemptId); n++;
        }
      }
      rec.migrated = {at: now(), count: n};
      dirty.add("profile");
      return n;
    }
    function readSnaps() {
      try { const x = JSON.parse(storage?.getItem(SNAP_KEY) || "[]"); return Array.isArray(x) ? x.filter(y => y && Number.isFinite(y.at) && typeof y.text === "string") : []; }
      catch (_) { return []; }
    }
    // Keep a copy of the record as it is now. daily: only when the newest copy is a day old.
    // Oldest copies are dropped to stay within SNAP_KEEP and SNAP_BYTES, or when storage is full.
    function snapshot(reason = "manual", daily = false) {
      if (!storage) return false;
      const n = Object.keys(rec.attempts).length + Object.keys(rec.armies).length + Object.keys(rec.games).length + Object.keys(rec.playbooks || {}).length;
      if (!n) return false;
      let list = readSnaps();
      const t = now();
      if (daily && list.length && t - list[list.length - 1].at < DAY) return false;
      const text = JSON.stringify(rec);
      if (list.length && list[list.length - 1].text === text) return false;
      list.push({at: t, reason: str(reason, 40) || "manual", counts: {attempts: Object.keys(rec.attempts).length, armies: Object.keys(rec.armies).length, games: Object.keys(rec.games).length}, text});
      while (list.length > SNAP_KEEP || (list.length > 1 && list.reduce((k, x) => k + x.text.length, 0) > SNAP_BYTES)) list.shift();
      for (;;) {
        try { storage.setItem(SNAP_KEY, JSON.stringify(list)); return true; }
        catch (_) { if (list.length <= 1) return false; list.shift(); }
      }
    }
    function save() {
      compact(rec);
      const ok = writeLocal();
      flush();
      notify();
      return ok;
    }

    // A second device may still have the profile it opened yesterday. A
    // drill on that device must not overwrite a newer report, pin or card.
    function* linkedDocs(record) {
      for (const game of Object.values(record.games))
        if (game.tableLesson) yield ["table-" + game.id, game];
      for (const [system, pin] of Object.entries(record.profile.lessonPins || {}))
        yield ["cue-" + system, pin];
      yield* Object.entries(record.detours);
    }
    const linkedVersion = row => row.tableLesson?.updated ?? row.updated ?? row.created ?? "removed-" + row.removed;
    let flushing = null, again = false;
    function docs() {
      const out = [];
      for (const k of dirty) {
        if (k.startsWith("att:") && rec.attempts[k.slice(4)]) out.push(["att-" + k.slice(4), rec.attempts[k.slice(4)], k]);
        else if (k.startsWith("branch-") && rec.branches[k]) out.push([k, rec.branches[k], k]);
      }
      // Publish references only after their attempts. Snapshot the profile
      // now so a pin made mid-flush waits for its own batch.
      if (dirty.has("profile")) {
        const {attempts, branches, detours, ...rest} = rec;
        const profile = clone(rest);
        delete profile.profile.lessonPins;
        for (const [key, row] of linkedDocs(rec)) {
          if (row.tableLesson) delete profile.games[row.id].tableLesson;
          if (remote.versions.get(key) !== linkedVersion(row)) out.push([key, clone(row), "profile"]);
        }
        out.push(["profile", profile, "profile"]);
      }
      return out;
    }
    async function flush() {
      if (!remote) return;
      if (flushing) { again = true; return flushing; }
      flushing = (async () => {
        do {
          again = false;
          const batch = docs(), gone = [...deleted];
          dirty.clear(); deleted.clear();
          try {
            for (const [k, v] of batch) {
              await remote.col.doc(k).set(clone(v));
              if (/^(table|cue|detour)-/.test(k)) remote.versions.set(k, linkedVersion(v));
            }
            for (const k of gone) {
              await remote.col.doc(k).delete();
              remote.versions.delete(k);
            }
            remoteState = "synced"; lastSync = now();
          } catch (e) {
            remoteState = "error";
            for (const [, , key] of batch) dirty.add(key);
            for (const key of gone) deleted.add(key);
            break;
          }
        } while (again);
        flushing = null;
        notify();
      })();
      return flushing;
    }
    async function connect(dbp, userp) {
      try {
        const [db, user] = await Promise.all([dbp, userp]);
        if (!db || !user?.id) { remoteState = "off"; notify(); return false; }
        const id = await user.id();
        if (!id) { remoteState = "off"; notify(); return false; }
        const col = db.collection("data/users/" + id);
        remoteState = "loading"; notify();
        const snap = await col.get();
        const got = empty(), table = empty();
        table.profile.lessonPins = {};
        for (const d of snap.docs || []) {
          const v = d.data();
          if (d.id === "profile" && isObj(v)) Object.assign(got, {...v, attempts: got.attempts, branches: got.branches, detours: got.detours});
          else if (d.id.startsWith("att-") && isObj(v) && v.attemptId) got.attempts[v.attemptId] = v;
          else if (d.id.startsWith("branch-")) mergeBranches(got.branches, {[d.id]:v});
          else if (d.id.startsWith("detour-") && validDetour(d.id, v)) table.detours[d.id] = v;
          else if (tableId(v?.id) && d.id === "table-" + v.id && v.tableLesson)
            table.games[v.id] = v;
          else if (d.id.startsWith("cue-") && GAMES.includes(d.id.slice(4)))
            table.profile.lessonPins[d.id.slice(4)] = v;
        }
        rec = merge(merge(rec, got), table);
        remote = {col, versions:new Map([...linkedDocs(table)].map(([k,row]) => [k, linkedVersion(row)]))};
        for (const branch of Object.values(rec.branches)) {
          if (!got.branches[branch.id] || branch.created < got.branches[branch.id].created) dirty.add(branch.id);
        }
        for (const [id, a] of Object.entries(rec.attempts)) {
          const old = got.attempts[id];
          if (!old || (a.replay && old.replay && old.id === a.id &&
            ((a.replay.revealed && !old.replay.revealed) || (a.lesson && !old.lesson) || (a.review && !old.review))))
            dirty.add("att:" + id);
        }
        dirty.add("profile");
        remoteState = "synced"; lastSync = now();
        writeLocal();
        await flush();
        notify();
        return true;
      } catch (e) {
        remote = null; remoteState = "error"; notify();
        return false;
      }
    }

    function setPin(game, lesson, t) {
      const pins = rec.profile.lessonPins ||= {};
      pins[game] = {lesson, updated: Math.max(t, (pins[game]?.updated ?? -1) + 1)};
      dirty.add("profile");
    }
    function linkable(g, id, t) {
      const lesson = g && lessonFor(rec, g.game, id);
      if (disputed(rec.attempts[id])) return null;
      return lesson && tableId(g.id) && gameDate(g.date) && g.date >= day(t) && !g.tableLesson &&
        !g.result && !g.goalMet && !g.bookmarks?.length && compatibleArmy(rec, g, lesson) ? lesson : null;
    }
    function attachLesson(g, lesson, t) {
      g.tableLesson = {...lesson, outcome: "", note: "", updated: t};
      g.updated = t;
      if (rec.profile.lessonPins?.[g.game]?.lesson?.attemptId === lesson.attemptId) setPin(g.game, null, t);
      dirty.add("profile");
    }
    // Link a game to a playbook ("" clears it). Fills an empty opponent and mission from the playbook, and
    // takes the playbook's army and version while the game has nothing recorded yet. A playbook for another
    // system, or written for a different saved army once the game has started, is refused.
    function started(g) { return !!(g.result || g.goalMet || g.bookmarks?.length || g.review || g.sheet || g.tableLesson?.outcome || g.tableLesson?.note); }
    function applyPlaybook(g, playbookId) {
      if (!playbookId) { delete g.playbookId; if (!started(g) && !g.plan) delete g.opponentVersion; return true; }
      const pb = rec.playbooks?.[playbookId];
      if (!pb || pb.game !== g.game) return false;
      if (pb.army?.id && g.army?.id && pb.army.id !== g.army.id && started(g)) return false;
      // An opponent version survives unlinking, deleting or replacing the plan after the game.
      if (!g.plan && (!started(g) || !g.playbookId)) {
        if (pb.opponentVersion) g.opponentVersion = pb.opponentVersion;
        else delete g.opponentVersion;
      }
      g.playbookId = pb.id;
      if (!g.opponent) g.opponent = str(pb.opponent, 80);
      if (!g.mission && pb.mission) g.mission = str(pb.mission, 80);
      if (pb.army?.id && rec.armies[pb.army.id] && !started(g)) g.army = {id: pb.army.id, v: pb.army.v ?? rec.armies[pb.army.id].versions.at(-1)?.v};
      return true;
    }
    /* The plan a game was played with is copied onto the game when the game begins (its first result, score,
     * bookmark or review), so editing or deleting the playbook later cannot rewrite it. late: the playbook was
     * linked after the game had begun, so the copy is not proof of the plan at the time. */
    const PLAN_KEYS = ["opponent", "mission", "plan", "firstOpen", "firstReply", "firstRevise", "secondOpen", "secondReply", "secondRevise", "failure", "endgame", "unverified", "keyUnits", "threats"];
    function keepPlan(g, late = false) {
      const pb = g.playbookId && rec.playbooks?.[g.playbookId];
      if (g.plan || !pb) return;
      g.plan = {playbookId: pb.id, at: now(), late: !!late, focus:pb.focus || "", bundle:pb.bundle, ...Object.fromEntries(PLAN_KEYS.map(k => [k, pb[k] || ""]))};
      if (g.mission) g.plan.mission = g.mission;
    }
    const begin = g => { if (!started(g)) keepPlan(g); };
    // A game whose day has passed began with the playbook as it stands before this change.
    function beforePlaybookChange(id) {
      for (const g of Object.values(rec.games)) if (g.playbookId === id && !g.plan && !started(g) && g.date < day(now())) {
        keepPlan(g); g.updated = Math.max(now(), (g.updated ?? -1) + 1);
      }
    }
    // What a game's plan was, and what its playbook says now where the two differ.
    function planOf(g) {
      const pb = g.playbookId ? rec.playbooks?.[g.playbookId] || null : null;
      if (g.plan) return {kept: clone(g.plan), late: !!g.plan.late, edits: pb && pb.id === g.plan.playbookId ? PLAN_KEYS.filter(k => k !== "opponent" && k !== "mission" && (pb[k] || "") !== (g.plan[k] || "")).map(k => ({k, now: pb[k] || ""})) : [], deleted: !pb};
      return started(g) && g.playbookId ? {kept: null, late: false, edits: [], deleted: !pb} : null;
    }
    // One game's matchup as every view should read it.
    function matchup(gameId) {
      const g = rec.games[gameId];
      if (!g) return null;
      const pb = g.playbookId ? rec.playbooks?.[g.playbookId] || null : null;
      const army = g.army?.id ? rec.armies[g.army.id] || null : null;
      const version = army ? army.versions.find(v => v.v === g.army.v) || null : null;
      const notes = [];
      if (g.playbookId && !pb) notes.push(g.plan ? "The playbook for this game was deleted. The plan you played is kept here." : "The playbook for this game was deleted.");
      if (!g.playbookId) notes.push("No playbook is linked to this game.");
      if (g.army?.id && !army) notes.push("The army for this game is no longer saved.");
      if (!g.army) notes.push("No saved army was recorded for this game.");
      if (army && version && army.versions.at(-1).v > version.v) notes.push(`Played with ${army.name || army.faction} v${version.v}; your latest is v${army.versions.at(-1).v}.`);
      if (pb?.army?.id && g.army?.id && (pb.army.id !== g.army.id || (pb.army.v != null && pb.army.v !== g.army.v)))
        notes.push(pb.army.id !== g.army.id ? "The playbook was written for a different army." : `The playbook was written for v${pb.army.v}; this game uses v${g.army.v}.`);
      const opponentVersion = rec.opponents?.[g.opponentVersion];
      if (g.opponentVersion && !opponentVersion) notes.push("The saved opposing roster is missing.");
      return clone({game: g, playbook: pb, opponentVersion: opponentVersion || null, army: army ? {id: army.id, name: army.name, faction: army.faction, v: version?.v ?? null, text: version?.text ?? null, detachments: version?.detachments ?? ""} : null,
        plan: planOf(g), opponent: g.opponent || pb?.opponent || "", mission: g.mission || pb?.mission || "", notes});
    }
    function plannedGame(id) {
      const g = rec.games[id];
      return g && rec.profile.nextGame?.[g.game]?.gameId === id ? g : null;
    }
    const api = {
      ready: true,
      init() { loadLocal(); const n = migrateLegacy(); if (n || dirty.size) writeLocal(); snapshot("daily", true); return n; },
      // ----- M2: recoverable copies and army history -----
      snapshot,
      snapshots() { return readSnaps().map(x => ({at: x.at, reason: x.reason, attempts: x.counts.attempts, armies: x.counts.armies, games: x.counts.games, bytes: x.text.length})); },
      // Merge a copy back in. Merging never removes anything, so this restores what an erase or a
      // replaced device lost without undoing what was added since.
      restoreSnapshot(at) {
        const x = readSnaps().find(y => y.at === at);
        if (!x) return {ok: false, error: "That copy is no longer on this device."};
        return api.importText(JSON.stringify({format: FORMAT, record: JSON.parse(x.text)}), {snapshot: false});
      },
      clearSnapshots() { try { storage?.removeItem(SNAP_KEY); return true; } catch (_) { return false; } },
      markExported() { rec.profile.lastExport = now(); rec.profile.updated = now(); dirty.add("profile"); save(); return rec.profile.lastExport; },
      // Every version of one saved army with what was decided with it: games, playbooks and practice answers.
      history(armyId) {
        const a = rec.armies[armyId];
        if (!a) return null;
        const count = v => { const m = new Map(); for (const u of v.units || []) m.set(u.line, (m.get(u.line) || 0) + 1); return m; };
        return a.versions.map((v, i) => {
          const prev = a.versions[i - 1], added = [], removed = [];
          if (prev) {
            const ca = count(prev), cb = count(v);
            for (const [line, n] of cb) for (let k = ca.get(line) || 0; k < n; k++) added.push(line);
            for (const [line, n] of ca) for (let k = cb.get(line) || 0; k < n; k++) removed.push(line);
          }
          const on = x => x?.army?.id === armyId && x.army.v === v.v;
          const answers = Object.values(rec.attempts).filter(on);
          const games = Object.values(rec.games).filter(on);
          return {v: v.v, saved: v.saved ?? null, detachments: v.detachments || "", lines: (v.units || []).length, text: v.text, mergedFrom: v.mergedFrom || null,
            added, removed, detachmentChanged: !!prev && (prev.detachments || "") !== (v.detachments || ""),
            games: games.map(g => ({id: g.id, date: g.date, opponent: g.opponent, result: g.result || ""})).sort((x, y) => x.date.localeCompare(y.date)),
            playbooks: Object.values(rec.playbooks || {}).filter(on).map(b => ({id: b.id, opponent: b.opponent})),
            answers: answers.filter(x => typeof x.ok === "boolean").length, right: answers.filter(x => x.ok === true).length,
            // M10: first answers on positions new to you (unfamiliar decisions), results and postgame lessons per version
            newAnswers: answers.filter(x => typeof x.ok === "boolean" && x.seen === "new" && !x.retry).length,
            newRight: answers.filter(x => x.ok === true && x.seen === "new" && !x.retry).length,
            results: Object.fromEntries(["win", "loss", "draw"].map(r => [r, games.filter(g => g.result === r && g.date <= day(now())).length])),
            lessons: games.filter(g => g.review?.lesson).sort((x, y) => x.date.localeCompare(y.date)).map(g => ({date: g.date, opponent: g.opponent || "", lesson: g.review.lesson}))};
        });
      },
      connect,
      onChange(f) { listeners.add(f); return () => listeners.delete(f); },
      status() {
        return {local:localSaved, remote:remoteState, lastSync, migrated:rec.migrated};
      },
      savedLabel() {
        if (remoteState === "synced") return "Saved to your private record";
        return (localSaved ? "Saved on this device" : "Session only") + (remoteState === "error" ? " · sync failed" : "");
      },
      record: () => clone(rec),
      attempts(game) { return Object.values(rec.attempts).filter(a => a.game === game).sort((a, b) => a.at - b.at).map(clone); },
      seen(q) { return !!rec.exposure["f:" + family(q)]; },
      // Opening a board consumes its novelty even when the player skips it.
      // Only this opening can earn first-view credit on a later commitment.
      openCourse(q) {
        if (!q?.skill || !q.title || !refreshLocal()) return null;
        const k = "f:" + family(q);
        if (rec.exposure[k]) return null;
        const opening = newId("view");
        rec.exposure[k] = {first:now(), opening};
        dirty.add("profile"); save();
        return opening;
      },
      bookmarkReplay(game,ref) {
        if (!GAMES.includes(game) || !ref?.eventId || !ref.cutoffId || !ref.mapRevision) return false;
        const k = "bookmark:" + replayKeys(game,ref).id + ":" + ref.revisionId + ":" + ref.mapRevision;
        rec.exposure[k] ||= {first:now(),pin:{...ref}};
        dirty.add("profile");
        return save();
      },
      replayBookmarks(revisionId) {
        return Object.values(rec.exposure).filter(e => e.pin && e.pin.revisionId === revisionId)
          .sort((a,b) => b.first - a.first).map(e => clone(e.pin));
      },
      saveBranch(game, ref, plan) {
        let branch;
        try { branch = makeBranch(game, ref, plan, now()); } catch (_) { return null; }
        if (!rec.branches[branch.id]) {
          rec.branches[branch.id] = branch;
          deleted.delete(branch.id);
          dirty.add(branch.id); save();
        } else if (!localSaved || remoteState === "error") save();
        return clone(rec.branches[branch.id]);
      },
      branches(game, ref) { return pinnedRows(rec.branches, replayRefKeys, game, ref); },
      saveDetour(game, ref, unitId, trial, cue = "") {
        if (typeof cue !== "string") return null;
        cue = cue.trim();
        const id = detourId(game, ref, unitId, trial, cue);
        if (!id || !refreshLocal()) return null;
        const old = rec.detours[id];
        if (!old || old.removed != null) {
          const created = Math.max(now(), (old?.removed ?? -1) + 1);
          if (!validTime(created)) return null;
          rec.detours[id] = clone({id,game,ref,unitId,trial,cue,created});
          deleted.delete(id);
          dirty.add("profile"); save();
        } else if (!localSaved || remoteState === "error") save();
        return clone(rec.detours[id]);
      },
      detours(game, ref) { return pinnedRows(rec.detours, detourRefKeys, game, ref); },
      removeDetour(id) {
        if (typeof id !== "string" || !refreshLocal() || !Object.hasOwn(rec.detours, id)) return false;
        const row = rec.detours[id];
        if (row.removed != null) return false;
        const removed = Math.max(now(), row.created);
        if (!validTime(removed)) return false;
        rec.detours[id] = {id, removed};
        dirty.add("profile"); save();
        return true;
      },
      markReplay(game, ref) {
        if (!GAMES.includes(game) || !ref?.eventId) return;
        const {id, revision} = replayKeys(game, ref);
        if (rec.exposure["view:" + id] && rec.exposure[revision]) return;
        const first = now();
        rec.exposure["view:" + id] ||= {first};
        rec.exposure[revision] ||= {first};
        dirty.add("profile");
        writeLocal(); flush();
      },
      replayPin(game, ref) {
        const {id, all, revisions, revision} = replayKeys(game, ref);
        // A changed extraction can split or rename an action. Do not certify a
        // fresh position if this source was seen in a different revision.
        const previouslySeen = !!(rec.exposure["view:" + id] || rec.exposure["view:" + all] ||
          Object.keys(rec.exposure).some(k => k.startsWith(revisions) && k !== revision));
        return {id, replay: {...ref, previouslySeen, revealed: false}};
      },
      revealReplay(attemptId) {
        const a = rec.attempts[attemptId];
        if (!a?.replay || a.replay.revealed) return false;
        a.replay.revealed = true;
        dirty.add("att:" + attemptId);
        return save();
      },
      replayLesson(attemptId, text, assessment) {
        const a = rec.attempts[attemptId], lesson = str(text, 240);
        if (!a?.replay?.revealed || a.lesson || !lesson) return false;
        a.lesson = lesson;
        a.gap = ["scoring", "feasibility", "counterplay", "fallback"].includes(assessment) ? assessment : "";
        a.ok = a.gap ? false : assessment === "keep" ? true : null;
        dirty.add("att:" + attemptId);
        return save();
      },
      addAttempt(entry, meta = {}) {
        const game = entry.game;
        if (entry.course && (!validCourse(entry) || !refreshLocal())) return null;
        if (!GAMES.includes(game) || typeof entry.id !== "string" || !entry.id || (entry.replay && !validReplay(entry))) return null;
        const attemptId = str(entry.attemptId, 120) || newId("a");
        if (attemptId in rec.attempts) return null;
        const fam = meta.title ? family({skill: entry.skill, title: meta.title, variant: meta.variant}) : null;
        const exposure = fam && rec.exposure["f:" + fam];
        const firstView = entry.course && meta.opening && exposure?.opening === meta.opening;
        const sawId = !!rec.exposure["id:" + entry.id], sawFam = exposure && !firstView;
        const seen = sawId ? "retry" : entry.replay ? (entry.replay.previouslySeen ? "viewed" : "new") :
          sawFam ? "familiar" : fam ? "new" : "unknown";
        const army = meta.army && rec.armies[meta.army.id] ? {id: meta.army.id, v: meta.army.v} : null;
        const a = {...clone(entry), attemptId, at: num(entry.at) ?? now(), seen, family: fam, title: str(meta.displayTitle || meta.title, 120) || null,
          variant: meta.variant ? 1 : 0, bundle: meta.bundle || bundle(game), army};
        rec.attempts[attemptId] = a;
        if (entry.replay || entry.course) a.retry = sawId;
        if (entry.replay) {
          rec.exposure[replayKeys(game, entry.replay).revision] ||= {first: a.at};
        }
        if (!sawId) rec.exposure["id:" + entry.id] = {first: a.at, attemptId};
        if (fam && !sawFam) rec.exposure["f:" + fam] = {first: exposure?.first ?? a.at, attemptId};
        dirty.add("att:" + attemptId);
        // Only a correct answer on a position you had not seen closes the
        // oldest open follow-up for that skill. A wrong answer, a retry or a
        // familiar position counts as practice and leaves it open.
        if (entry.source === "drill" && !entry.focus) {
          // A follow-up from a game belongs to the army played in that game: practice with another army
          // (Orks drills against a Necrons game's follow-up) does not close it or count as a try.
          const sameArmy = x => {
            const g = rec.games[x.gameId]?.army?.id;
            if (!g) return true;
            if (army) return g === army.id;
            // the drill's list is not a saved army: compare factions instead
            return !meta.faction || !rec.armies[g] || norm(rec.armies[g].faction) === norm(meta.faction);
          };
          const open = Object.values(rec.assignments).filter(x => x.game === game && !credit(rec,x) && lc(x.skill) === lc(entry.skill) && sameArmy(x)).sort((x, y) => x.created - y.created)[0];
          if (open) {
            if (entry.ok === true && seen === "new") open.done = {attemptId, at: a.at, ok: true};
            else open.tries = {count: (open.tries?.count || 0) + 1, last: {attemptId, at: a.at, ok: entry.ok ?? null, seen}};
            open.updated = now(); dirty.add("profile");
          }
        }
        dirty.add("profile");
        save();
        return clone(a);
      },
      attachReview(attemptId, review) {
        const a = rec.attempts[attemptId];
        if (!a || a.review || !review) return false;
        a.review = clone(review); dirty.add("att:" + attemptId); save();
        return true;
      },
      dispute(attemptId, value) {
        const a = rec.attempts[attemptId];
        if (!a || !isObj(value)) return false;
        const at = Math.max(now(), (a.dispute?.closed ?? a.dispute?.at ?? -1) + 1);
        a.dispute = {reason: str(value.reason, 20) || "other", note: str(value.note, 300) || "", at, status: "open"};
        dirty.add("att:" + attemptId); dirty.add("profile"); save();
        return true;
      },
      withdraw(attemptId) {
        const a = rec.attempts[attemptId];
        if (!a || !disputed(a)) return false;
        a.dispute = {...a.dispute, status: "withdrawn", closed: Math.max(now(),a.dispute.at+1)};
        dirty.add("att:" + attemptId); dirty.add("profile"); save();
        return true;
      },
      disputes(game) { return Object.values(rec.attempts).filter(a => a.game === game && disputed(a)).map(clone); },
      // Armies
      armies(game) { return Object.values(rec.armies).filter(a => !game || a.game === game).map(clone); },
      // The army you train, with current: the version you chose to train with (the latest until you choose).
      active(game) { const id = rec.profile.active?.[game]; return id && rec.armies[id] ? {...clone(rec.armies[id]), current: activeVersion(game)} : null; },
      saveArmy({game, faction, detachments = "", name = "", text}) {
        if (!GAMES.includes(game) || !str(faction, 80) || !str(text, 20000)) return null;
        const entries = parseLines(text);
        if (!entries.length) return null;
        const current = rec.profile.active?.[game] && rec.armies[rec.profile.active[game]];
        let army = current && norm(current.faction) === norm(faction) ? current : Object.values(rec.armies).find(a => a.game === game && norm(a.faction) === norm(faction));
        const t = now();
        if (!army) { army = {id: newId("army"), game, faction: str(faction, 80), versions: [], created: t}; rec.armies[army.id] = army; }
        const last = army.versions[army.versions.length - 1];
        if (!last || last.text !== text.trim() || last.detachments !== str(detachments, 200)) {
          army.versions.push({v: (last?.v || 0) + 1, saved: t, text: text.trim().slice(0, 20000), detachments: str(detachments, 200),
            units: assignIds(last?.units, entries), bundle: bundle(game)});
        }
        army.name = str(name, 80) || army.name || str(faction, 80);
        army.updated = t;
        rec.profile.active = {...rec.profile.active, [game]: army.id};
        rec.profile.activeVersion = {...rec.profile.activeVersion, [game]: army.versions.at(-1).v};
        rec.profile.updated = t;
        dirty.add("profile"); save();
        return clone(army);
      },
      // Skills to emphasise for one saved army (null restores Pip's default).
      setEmphasis(armyId, skills) {
        const a = rec.armies[armyId];
        if (!a || (skills !== null && (!Array.isArray(skills) || skills.some(x => !str(x, 40))))) return false;
        const next = {...(rec.profile.emphasis || {})};
        if (skills === null) delete next[armyId]; else next[armyId] = [...new Set(skills.map(x => str(x, 40)))].slice(0, 8);
        rec.profile.emphasis = next; rec.profile.updated = now(); dirty.add("profile"); save();
        return true;
      },
      // Rules-change awareness (phase 2 R4, WC-052): per faction, the export
      // sha and a fingerprint of each unit in your saved armies, as last acknowledged.
      rulesSeen(game, faction) { const x = rec.profile.rulesSeen?.[game]?.[norm(faction)]; return x ? clone(x) : null; },
      setRulesSeen(game, faction, snap) {
        if (!GAMES.includes(game) || !str(faction, 80) || !isObj(snap) || !isObj(snap.units) || Object.keys(snap.units).length > 200) return false;
        const units = {};
        for (const [k, v] of Object.entries(snap.units)) if (str(k, 120) && /^[0-9a-f]{1,16}$/.test(String(v))) units[str(k, 120)] = String(v);
        const stats = Object.fromEntries(Object.entries(snap.stats || {}).filter(([k,v]) =>
          Object.hasOwn(units,k) && isObj(v) && JSON.stringify(v).length < 4096).map(([k,v]) => [k,clone(v)]));
        const all = {...(rec.profile.rulesSeen || {})};
        all[game] = {...(all[game] || {}), [norm(faction)]: {sha: str(snap.sha, 160), date: str(snap.date, 30), units, stats, at: now()}};
        rec.profile.rulesSeen = all; rec.profile.updated = now(); dirty.add("profile"); save();
        return true;
      },
      setActive(game, id, version) {
        const army = rec.armies[id];
        if (!army || army.game !== game) return false;
        const v = version ?? army.versions.at(-1)?.v;
        if (!army.versions.some(x => x.v === v)) return false;
        rec.profile.active = {...rec.profile.active, [game]: id};
        rec.profile.activeVersion = {...rec.profile.activeVersion, [game]: v};
        rec.profile.updated = now(); dirty.add("profile"); save(); return true;
      },
      // Saved versions whose list is the text on screen. opts.detachments narrows them to the same build; a version
      // saved without detachments, or a setup with none chosen, can't rule anything out.
      armiesFor(game, faction, text, opts = {}) {
        const t = String(text || "").trim(), key = detKey;
        const want = key(opts.detachments), out = [];
        if (!t) return out;
        for (const a of Object.values(rec.armies)) if (a.game === game && norm(a.faction) === norm(faction))
          for (const v of a.versions) if (v.text === t && (!want || !v.detachments || key(v.detachments) === want)) out.push({id: a.id, v: v.v, name: a.name, detachments: v.detachments || "", exact: !!want && key(v.detachments) === want});
        return out;
      },
      // The one saved version on screen, or null. opts.active is the version the player loaded or picked and wins while
      // it still matches. When the same list was saved more than once and nothing settles it, nothing is credited.
      armyFor(game, faction, text, opts = {}) {
        let xs = this.armiesFor(game, faction, text, opts);
        const on = opts.active && xs.find(x => x.id === opts.active.id && x.v === opts.active.v);
        if (on) return {id: on.id, v: on.v};
        if (xs.some(x => x.exact)) xs = xs.filter(x => x.exact);
        // the same build saved again later is one build: its latest version
        xs = xs.filter((x, i) => !xs.some((y, j) => j > i && y.id === x.id && detKey(y.detachments) === detKey(x.detachments)));
        return xs.length === 1 ? {id: xs[0].id, v: xs[0].v} : null;
      },
      // Games and follow-ups
      today: () => day(now()),
      pinLesson(game, attemptId) {
        if (!GAMES.includes(game) || !refreshLocal()) return false;
        const lesson = lessonFor(rec, game, attemptId);
        if (attemptId !== null && (!lesson || disputed(rec.attempts[attemptId]))) return false;
        if (lesson?.ref.course) {
          const id = rec.profile.active?.[game];
          if (id && !compatibleArmy(rec, {army:{id}}, lesson)) return false;
        }
        setPin(game, lesson, now()); save();
        return true;
      },
      pinnedLesson(game) {
        const pin = rec.profile.lessonPins?.[game]?.lesson;
        return matchesLesson(rec, game, pin) ? clone(rec.attempts[pin.attemptId]) : null;
      },
      canLinkLesson(gameId, attemptId) { return !!linkable(plannedGame(gameId), attemptId, now()); },
      linkLesson(gameId, attemptId) {
        if (!refreshLocal()) return false;
        const g = plannedGame(gameId), t = now(), lesson = linkable(g, attemptId, t);
        if (!lesson) return false;
        attachLesson(g, lesson, t); save();
        return true;
      },
      setNextGame(game, x) {
        if (!GAMES.includes(game)) return false;
        rec.profile.nextGame = {...rec.profile.nextGame, [game]: x ? {date: str(x.date, 10), opponent: str(x.opponent, 80), gameId: str(x.gameId, 80)} : null};
        rec.profile.updated = now(); dirty.add("profile"); save(); return true;
      },
      saveGame(x) {
        if (!GAMES.includes(x.game) || !refreshLocal()) return null;
        const t = now(), prior = x.id && rec.games[x.id];
        if (x.id && prior?.game !== x.game) return null;
        const id = prior ? x.id : newId("game"), old = prior || {bookmarks: [], created: t, bundle: bundle(x.game)};
        const active = rec.profile.active?.[x.game];
        const simulation = !prior && (x.simulated === true || x.source === "simulation");
        const g = {...old, ...(simulation ? {simulated:true} : {}), id, game: x.game, date: str(x.date ?? old.date, 10) || day(t),
          opponent: str(x.opponent ?? old.opponent, 80), mission: str(x.mission ?? old.mission, 80),
          goal: str(x.goal ?? old.goal, 200), result: ["win", "loss", "draw", ""].includes(x.result) ? x.result : old.result || "",
          goalMet: ["yes", "partly", "no", "unsure", ""].includes(x.goalMet) ? x.goalMet : old.goalMet || "",
          army: prior && !x.fixArmy ? old.army : x.army === false ? null : x.army ? clone(x.army) : active ? {id: active, v: activeVersion(x.game)} : null,
          updated: Math.max(t, (old.updated ?? -1) + 1)};
        // A game that has not been played has no result, score or bookmarks to count.
        if (g.date > day(t) && (g.result || g.goalMet || (prior && started(g)))) return null;
        if (old.tableLesson && (g.date !== old.date ||
            (x.tableLesson && x.tableLesson.attemptId !== old.tableLesson.attemptId))) return null;
        if (x.lessonOutcome !== undefined || x.lessonNote !== undefined) {
          const row = old.tableLesson, displayed = x.lessonUpdated ?? x.tableLesson?.updated;
          if (!row || (displayed !== undefined && displayed !== row.updated)) return null;
          const outcome = x.lessonOutcome === undefined ? row.outcome : x.lessonOutcome;
          const note = x.lessonNote === undefined ? row.note : str(x.lessonNote, 240);
          if (!lessonOutcomes.includes(outcome) || ((outcome || note) && g.date > day(t))) return null;
          if (outcome !== row.outcome || note !== row.note)
            g.tableLesson = {...row, outcome, note, updated: Math.max(t, row.updated + 1)};
        }
        if (x.lessonId) {
          const lesson = !x.id && x.next && linkable(g, x.lessonId, t);
          if (!lesson) return null;
          attachLesson(g, lesson, t);
        }
        // M5: the playbook this game is played with (one matchup across Prepare, the table and review)
        if (x.playbookId !== undefined && x.playbookId !== (old.playbookId || "")) {
          if (!applyPlaybook(g, x.playbookId)) return null;
        }
        if (started(g) && !(prior && started(prior))) keepPlan(g, !prior);
        else if (started(g) && prior && !prior.playbookId) keepPlan(g, true);
        rec.games[id] = g;
        if (x.next) rec.profile.nextGame = {...rec.profile.nextGame, [x.game]: {date: g.date, opponent: g.opponent, gameId: id}};
        rec.profile.updated = t;
        dirty.add("profile"); save();
        return clone(rec.games[id]);
      },
      matchup,
      // The planned next game for a system, while nothing has been recorded on it yet.
      openGame(game) {
        const id = rec.profile.nextGame?.[game]?.gameId, g = id && rec.games[id];
        return g && g.game === game && g.date >= day(now()) && !started(g) ? clone(g) : null;
      },
      linkPlaybook(gameId, playbookId) {
        const g = rec.games[gameId];
        if (!g || !refreshLocal()) return null;
        const next = clone(g);
        if (!applyPlaybook(next, str(playbookId, 80))) return null;
        if (started(next) && !g.playbookId) keepPlan(next, true);
        next.updated = Math.max(now(), (g.updated ?? -1) + 1);
        rec.games[gameId] = next;
        if (rec.profile.nextGame?.[g.game]?.gameId === gameId) rec.profile.nextGame = {...rec.profile.nextGame, [g.game]: {...rec.profile.nextGame[g.game], opponent: next.opponent}};
        rec.profile.updated = now(); dirty.add("profile"); save();
        return clone(next);
      },
      gamesFor(playbookId) { return Object.values(rec.games).filter(g => g.playbookId === playbookId).sort((a, b) => b.date.localeCompare(a.date)).map(clone); },
      games(game) { return Object.values(rec.games).filter(g => !game || g.game === game).sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created).map(clone); },
      bookmark(gameId, b) {
        const g = rec.games[gameId];
        if (!g || !str(b.did, 400) || !str(b.skill, 60)) return null;
        const t = now(), mark = {at: t, round: str(String(b.round ?? ""), 10), phase: str(b.phase, 40), score: str(b.score, 40),
          did: str(b.did, 400), alternative: str(b.alternative, 400), known: str(b.known, 400), unknown: str(b.unknown, 400), skill: str(b.skill, 60)};
        if (g.date > day(t)) return null;
        while ((g.bookmarks || []).some(b => b.at === mark.at)) mark.at++; // `at` is the bookmark's id
        if (b.quick === true) mark.quick = true;
        begin(g);
        g.bookmarks = [...(g.bookmarks || []), mark].slice(-20); g.updated = t;
        const a = {id: newId("follow"), game: g.game, gameId, mark: mark.at, skill: mark.skill, note: mark.did, created: t, done: null, updated: t};
        rec.assignments[a.id] = a;
        dirty.add("profile"); save();
        return clone(a);
      },
      // Fill in or correct a bookmark in place (burndown 103). It keeps its id (`at`) and its one follow-up.
      editBookmark(gameId, at, b) {
        const g = rec.games[gameId], old = g?.bookmarks?.find(x => x.at === at);
        if (!old || !isObj(b) || !refreshLocal()) return null;
        const live = rec.games[gameId], was = live.bookmarks?.find(x => x.at === at); if (!was) return null;
        const t = now(), mark = {...was};
        for (const [k, n] of [["round", 10], ["phase", 40], ["score", 40], ["did", 400], ["alternative", 400], ["known", 400], ["unknown", 400], ["skill", 60]])
          if (b[k] !== undefined) mark[k] = str(String(b[k] ?? ""), n);
        if (!mark.did || !mark.skill) return null;
        delete mark.quick;
        live.bookmarks = live.bookmarks.map(x => x.at === at ? mark : x);
        live.updated = Math.max(t, (live.updated ?? -1) + 1);
        const follow = Object.values(rec.assignments).find(a => a.gameId === gameId && (a.mark === at || (a.mark === undefined && a.created === at && a.note === was.did)));
        if (follow && !follow.done) Object.assign(follow, {skill: mark.skill, note: mark.did, updated: Math.max(t, (follow.updated ?? -1) + 1)});
        dirty.add("profile"); save();
        return clone(mark);
      },
      // Score sheet (points by round, command points, rules used): cleaned by WHScoreSheet, stored on the game.
      saveSheet(gameId, sheet) {
        const X = root.WHScoreSheet || (node && require("./score_sheet.js"));
        if (!X || !refreshLocal()) return null;
        const g = rec.games[gameId];
        if (!g || g.date > day(now())) return null;
        begin(g);
        g.sheet = X.clean(sheet);
        g.updated = Math.max(now(), (g.updated ?? -1) + 1);
        dirty.add("profile"); save();
        return clone(g.sheet);
      },
      // Postgame review (phase 2 R4, WC-049): up to three bookmarked decisions,
      // assumptions, what worked and failed, dice recorded with their odds, one
      // lesson and two exercises. Stored on the game, so it syncs with it.
      saveGameReview(gameId, x) {
        const g = rec.games[gameId];
        if (!g || !isObj(x) || !str(x.lesson, 300) || g.date > day(now())) return null;
        const marks = new Set((g.bookmarks || []).map(b => b.at));
        const t = now(), decisions = (Array.isArray(x.decisions) ? x.decisions : []).filter(at => marks.has(at)).slice(0, 3);
        const dice = (Array.isArray(x.dice) ? x.dice : []).filter(d => isObj(d) && marks.has(d.at) && Number.isInteger(d.need) && [1, 2, 3].includes(d.dice) &&
            (d.rolled == null || (Number.isInteger(d.rolled) && d.rolled >= d.dice && d.rolled <= d.dice * 6)) && (d.mod == null || (Number.isInteger(d.mod) && Math.abs(d.mod) <= 20)))
          .slice(0, 3).map(d => ({at: d.at, dice: d.dice, need: d.need, rolled: d.rolled ?? null, ...(d.mod ? {mod: d.mod} : {})}));
        begin(g);
        g.review = {decisions, assumptions: str(x.assumptions, 400), worked: str(x.worked, 400), failed: str(x.failed, 400), dice,
          lesson: str(x.lesson, 300), exercises: (Array.isArray(x.exercises) ? x.exercises : []).map(e => str(e, 120)).filter(Boolean).slice(0, 2),
          created: g.review?.created || t, updated: t};
        g.updated = Math.max(t, (g.updated ?? -1) + 1);
        dirty.add("profile"); save();
        return clone(g.review);
      },
      // Your own note on a unit, kept by army and unit name so a roster edit never removes it.
      note(game, faction, unit) { return rec.notes?.[[game, norm(faction), norm(unit)].join("|")]?.text || ""; },
      setNote(game, faction, unit, text) {
        if (!GAMES.includes(game) || !str(faction, 80) || !str(unit, 120)) return false;
        const k = [game, norm(faction), norm(unit)].join("|"), t = now();
        rec.notes = rec.notes || {};
        rec.notes[k] = {text: str(text, 600), updated: t};
        dirty.add("profile"); save();
        return true;
      },
      // List experiments (R5): a hypothesis, both list versions, the fixed context,
      // observations and a reversal rule. Kept in the profile document.
      /* M10 (2026-12-19): what an experiment's list has done at the table. Games with the same army (by faction)
       * since the experiment started, their results and lessons, and the saved army version whose text matches the
       * experiment's new list, if any. Counts only: too few games to tell anything are said to be too few. */
      experimentRecord(id) {
        const x = rec.experiments?.[id];
        if (!x) return null;
        const flat = t => String(t || "").replace(/\s+/g, " ").trim().toLowerCase();
        const armies = Object.values(rec.armies).filter(a => a.game === x.game && (!x.faction || norm(a.faction) === norm(x.faction)));
        const tested = a => a.versions.filter(v => flat(v.text) === flat(x.after) && (!x.detachments || !v.detachments || detKey(v.detachments) === detKey(x.detachments)));
        const army = armies.find(a => tested(a).length) || armies[0], same = army ? tested(army) : [], version = same.at(-1) || null;
        const start = day(x.created), today = day(now());
        const real = g => !g.simulated && g.source !== "simulation";
        const comparisons = [];
        const eligible = Object.values(rec.games).filter(g => g.game === x.game && g.date >= start && g.date <= today && ["win","loss","draw"].includes(g.result));
        for (const a of armies) for (const v of a.versions) {
          const side = flat(v.text) === flat(x.before) ? "before" : tested(a).includes(v) ? "after" : null;
          if (!side) continue;
          const matched = eligible.filter(g => g.army?.id === a.id && g.army.v === v.v);
          const rows = matched.filter(real).map(g => {
            const entry = g.fieldTests?.[id], facts = entry?.army === a.id && entry.v === v.v ? entry : {};
            return {id:g.id,date:g.date,opponent:g.opponent,order:facts.order || "",combat:facts.combat || "",job:facts.job || "",lost:facts.lost || "",note:facts.note || ""};
          });
          const counts = (field,values) => Object.fromEntries([...values,""].map(value=>[value || "unknown",rows.filter(r=>r[field]===value).length]));
          comparisons.push({side,army:a.id,name:a.name,v:v.v,rows,simulated:matched.length-rows.length,order:counts("order",["first","second"]),
            combat:counts("combat",["yes","no"]),job:counts("job",["yes","no"]),lost:counts("lost",["yes","no"])});
        }
        const games = Object.values(rec.games).filter(g => real(g) && g.game === x.game && (g.date || day(g.created || 0)) >= start &&
          (!army || g.army?.id === army.id || !g.army)).sort((a, b) => a.date.localeCompare(b.date));
        const withList = version ? games.filter(g => g.army?.id === army.id && same.some(v => v.v === g.army.v)) : [];
        // n: finished games with a result. played: also those whose date has come or that have notes. graded: goal rated.
        const tally = gs => {
          const w = r => gs.filter(g => g.result === r && g.date <= today).length, n = w("win") + w("loss") + w("draw");
          const played = gs.filter(g => g.result || started(g) || g.date < today).length;
          return {n, win: w("win"), loss: w("loss"), draw: w("draw"), played, scheduled: gs.length - played,
            graded: gs.filter(g => g.goalMet && g.goalMet !== "unsure").length};
        };
        const mine = version ? tally(withList) : null;
        return {comparisons, army: army ? {id: army.id, faction: army.faction} : null, version: version ? version.v : null, since: tally(games), withList: mine,
          lessons: (version ? withList : games).filter(g => g.review?.lesson).map(g => ({date: g.date, lesson: g.review.lesson})).slice(-3), need: 5, enough: !!mine && mine.n >= 5};
      },
      saveFieldTest(id, gameId, facts) {
        if (!refreshLocal() || !isObj(facts)) return false;
        const match = this.experimentRecord(id)?.comparisons.find(c=>c.rows.some(r=>r.id===gameId));
        const g = rec.games[gameId];
        if (!g || !match) return false;
        const pick = (v,options = ["yes","no"]) => options.includes(v) ? v : "";
        g.fieldTests = {...g.fieldTests,[id]:{army:match.army,v:match.v,order:pick(facts.order,["first","second"]),
          combat:pick(facts.combat),job:pick(facts.job),lost:pick(facts.lost),note:str(facts.note,200)}};
        g.updated = Math.max(now(),g.updated+1);
        dirty.add("profile"); save(); return true;
      },
      experiments(game) { return Object.values(rec.experiments || {}).filter(x => !game || x.game === game).sort((a, b) => b.updated - a.updated).map(clone); },
      saveExperiment(x) {
        if (!isObj(x) || !GAMES.includes(x.game) || !str(x.hypothesis, 400) || !str(x.before, 20000) || !str(x.after, 20000)) return null;
        rec.experiments = rec.experiments || {};
        const old = x.id && rec.experiments[x.id], t = now();
        if (!old && Object.keys(rec.experiments).length >= 40) return null;
        const e = {id: old ? old.id : newId("x"), game: x.game, faction: str(x.faction, 80), title: str(x.title, 120) || str(x.hypothesis, 60),
          hypothesis: str(x.hypothesis, 400), target: str(x.target, 400), before: str(x.before, 20000), after: str(x.after, 20000),
          ...(x.detachments != null ? {detachments: str(x.detachments, 200)} : {}), ...(x.opponent ? {opponent: str(x.opponent, 30000)} : {}),
          context: str(x.context, 300), reversal: str(x.reversal, 300), status: ["open", "kept", "reverted"].includes(x.status) ? x.status : old?.status || "open",
          observations: old ? old.observations : [], created: old ? old.created : t, updated: t};
        rec.experiments[e.id] = e; dirty.add("profile"); save();
        return clone(e);
      },
      observe(id, text, result) {
        const e = rec.experiments?.[id];
        if (!e || !str(text, 400) || !["supports", "against", "unclear"].includes(result) || e.observations.length >= 50) return false;
        e.observations.push({at: now(), text: str(text, 400), result}); e.updated = now(); dirty.add("profile"); save();
        return true;
      },
      removeExperiment(id) { if (!rec.experiments?.[id]) return false; delete rec.experiments[id]; dirty.add("profile"); save(); return true; },
      // Opposing lists have their own immutable version IDs. Saving one never changes the training army.
      opponents(game) {
        return Object.values(rec.opponents || {}).filter(o => !game || o.game === game)
          .sort((a, b) => b.updated - a.updated || b.v - a.v).map(clone);
      },
      saveOpponent({game, name, faction, text, detachments = ""}) {
        name = str(name, 80); faction = str(faction, 80); detachments = str(detachments, 200);
        if (!GAMES.includes(game) || !name || !faction || !str(text, 20000) || text.length > 20000 || !refreshLocal()) return null;
        rec.opponents ||= {};
        const series = this.opponents(game).filter(o => norm(o.name) === norm(name) && norm(o.faction) === norm(faction));
        const same = series.find(o => o.text === text.trim() && o.detachments === detachments);
        if (same) return same;
        if (Object.keys(rec.opponents).length >= 100) return null;
        const v = 1 + Math.max(0, ...series.map(o => o.v));
        const o = {id: newId("opp"), game, name, faction, text: text.trim(), detachments, v, updated: now()};
        rec.opponents[o.id] = o; dirty.add("profile"); save();
        return clone(o);
      },
      // Matchup playbooks (R5): your plan first, then both turn-order branches,
      // a failure plan, the endgame task and the facts you have not checked.
      playbooks(game) { return Object.values(rec.playbooks || {}).filter(x => !game || x.game === game).sort((a, b) => b.updated - a.updated).map(clone); },
      savePlaybook(x) {
        if (!isObj(x) || !GAMES.includes(x.game) || !str(x.opponent, 120) || !str(x.plan, 600)) return null;
        rec.playbooks = rec.playbooks || {};
        const old = x.id && rec.playbooks[x.id], t = Math.max(now(), (old?.updated ?? -1) + 1); // two edits in one clock tick keep their order
        if (!old && Object.keys(rec.playbooks).length >= 40) return null;
        const f = k => str(x[k], 600);
        const b = {id: old ? old.id : newId("p"), game: x.game, opponent: str(x.opponent, 120), opponentId: str(x.opponentId, 40), army: isObj(x.army) ? {id: str(x.army.id, 80), v: num(x.army.v)} : null,
          plan: f("plan"), firstOpen: f("firstOpen"), firstReply: f("firstReply"), firstRevise: f("firstRevise"),
          secondOpen: f("secondOpen"), secondReply: f("secondReply"), secondRevise: f("secondRevise"),
          failure: f("failure"), endgame: f("endgame"), unverified: f("unverified"), factsVerified: x.factsVerified === true && !f("unverified"), focus: str(x.focus, 40),
          mission: str(x.mission, 120), keyUnits: str(x.keyUnits, 300), threats: f("threats"), bundle: bundle(x.game), created: old ? old.created : t, updated: t};
        const version = old ? old.opponentVersion : x.opponentVersion;
        if (version) {
          if (rec.opponents?.[version]?.game !== x.game) return null;
          b.opponentVersion = version;
          b.opponentId = "";
        }
        if (old) beforePlaybookChange(old.id);
        rec.playbooks[b.id] = b; dirty.add("profile"); save();
        return clone(b);
      },
      // Counterplay cards (phase 2 R2): five questions on one committed decision,
      // keyed by what was decided ("attempt:<id>", "branch:<id>", "playbook:<id>").
      counterplay(key) { const x = rec.counterplay?.[key]; return x ? clone(x) : null; },
      counterplays(game) { return Object.values(rec.counterplay || {}).filter(x => !game || x.game === game).sort((a, b) => b.updated - a.updated).map(clone); },
      saveCounterplay(x) {
        const key = str(x?.key, 120);
        if (!isObj(x) || !GAMES.includes(x.game) || !/^(attempt|branch|playbook):[\w.:-]{1,100}$/.test(key) || !isObj(x.answers)) return null;
        rec.counterplay = rec.counterplay || {};
        const old = rec.counterplay[key], t = now();
        if (!old && Object.keys(rec.counterplay).length >= 300) return null;
        const answers = {};
        for (const k of ["goal", "reply", "assumption", "failure", "flexible"]) answers[k] = str(x.answers[k], 300);
        const row = {key, game: x.game, kind: key.split(":")[0], label: str(x.label, 160), skill: str(x.skill, 40), answers, created: old ? old.created : t, updated: t};
        rec.counterplay[key] = row; dirty.add("profile"); save();
        return clone(row);
      },
      removePlaybook(id) { if (!rec.playbooks?.[id]) return false; beforePlaybookChange(id); delete rec.playbooks[id]; dirty.add("profile"); save(); return true; },
      assignments(game) { return Object.values(rec.assignments).filter(a => !game || a.game === game).sort((a, b) => a.created - b.created).map(a=>clone({...a,done:credit(rec,a)})); },
      recommend(game, items, limit, opts) { return recommend(rec, game, items, now(), limit, opts); },
      progress(game) { return progress(rec, game); },
      // Backup
      exportText() { return JSON.stringify({format: FORMAT, exportedAt: new Date(now()).toISOString(), record: rec}, null, 1); },
      importText(text, opts = {}) {
        let data;
        try { data = JSON.parse(text); } catch (_) { return {ok: false, error: "The file is not valid JSON. Nothing was changed."}; }
        if (!isObj(data) || data.format !== FORMAT) return {ok: false, error: "This is not a coaching record backup. Nothing was changed."};
        const v = validate(data.record);
        if (!v.ok) return {ok: false, error: v.error + " Nothing was changed."};
        const before = Object.keys(rec.attempts).length, beforeArmies = Object.keys(rec.armies).length, beforeGames = Object.keys(rec.games).length;
        const priorBranches = rec.branches;
        const report = {armyVersions: []};
        if (opts.snapshot !== false) snapshot("before import");
        try { rec = merge(rec, data.record, report); }
        catch (_) { return {ok: false, error: "A saved game or replay lesson conflicts with this record. Nothing was changed."}; }
        for (const branch of Object.values(rec.branches)) {
          if (!priorBranches[branch.id] || branch.created < priorBranches[branch.id].created) {
            deleted.delete(branch.id);
            dirty.add(branch.id);
          }
        }
        for (const id of Object.keys(rec.attempts)) dirty.add("att:" + id);
        dirty.add("profile");
        // The merge is in this page now; say whether it was stored anywhere that outlasts the page.
        const kept = save();
        return {ok: true, attempts: Object.keys(rec.attempts).length - before, armies: Object.keys(rec.armies).length - beforeArmies,
          games: Object.keys(rec.games).length - beforeGames, armyVersions: report.armyVersions,
          saved: kept, remote: remoteState};
      },
      eraseAll() {
        refreshLocal();
        const copy = snapshot("before erase");
        for (const id of Object.keys(rec.attempts)) deleted.add("att-" + id);
        for (const id of Object.keys(rec.branches)) deleted.add(id);
        for (const [key] of linkedDocs(rec)) deleted.add(key);
        deleted.add("profile");
        rec = empty(); rec.migrated = {at: now(), count: 0, erased: true, resetId: newId("reset")};
        dirty.clear();
        if (storage) { try { storage.removeItem(LOCAL_KEY); for (const g of GAMES) { storage.removeItem("pip-practice-v1-" + g); storage.removeItem("pip-session-v1-" + g); } storage.removeItem("wh-open-drill-v1"); } catch (_) {} }
        writeLocal(true); flush(); notify();
        return {ok: true, copy};
      }
    };
    return api;
  }

  const lib = {SNAP_KEY, create, empty, family, disputed, bundle, parseLines, assignIds, merge, validate, compact, recommend, progress, SCHEMA, FORMAT, LOCAL_KEY};
  if (node) module.exports = lib;
  else {
    const store = create();
    store.init();
    root.WHRecord = Object.assign(store, {lib});
    // Inside the Claude viewer, sync with the signed-in person's private documents.
    if (typeof root.claude !== "undefined" && root.claude?.use) {
      const dbp = Promise.resolve().then(() => root.claude.use("db")).catch(() => null);
      const up = Promise.resolve().then(() => root.claude.use("user")).catch(() => null);
      root.WHRecord.connected = store.connect(dbp, up);
    }
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
