/* Personal coaching record: practice attempts, which positions have been seen,
 * saved armies with stable unit ids, games, follow-up assignments and backup.
 * The record lives in this browser and, inside the Claude viewer, in the signed-in
 * person's private documents (data/users/<id>/...), so it follows them between
 * devices. No player names, no outside calls. Exposes WHRecord. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const SCHEMA = 2, LOCAL_KEY = "pip-record-v2", FORMAT = "pip-coaching-record";
  const GAMES = ["40k", "aos"];
  const KEEP_DETAIL = 600;            // per system; older attempts keep only their counts and ids
  const DAY = 864e5, DUE_AFTER = 20 * 36e5;
  const str = (x, n = 300) => (typeof x === "string" ? x.trim().slice(0, n) : "");
  const num = x => (Number.isFinite(x) ? x : null);
  const norm = s => String(s || "").toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
  const clone = x => JSON.parse(JSON.stringify(x));
  const day = t => new Date(t).toISOString().slice(0, 10);
  let serial = 0;
  const newId = p => p + "-" + (root.crypto?.randomUUID?.() || Date.now().toString(36) + (++serial) + Math.random().toString(36).slice(2, 8));

  function empty() {
    return {schema: SCHEMA, attempts: {}, exposure: {}, armies: {}, games: {}, assignments: {}, notes: {}, experiments: {}, playbooks: {}, branches: {},
      profile: {active: {}, nextGame: {}, updated: 0}, migrated: null};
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
      ["sourceHash","gameId","revisionId","eventId","cutoffId"].every(k => str(r[k], 200) && r[k].length <= 200) &&
      (str(r.mapRevision,200) || Number.isInteger(r.mapRevision)) && typeof r.revealed === "boolean" &&
      r.eventId !== "all" && r.eventId !== "start" && r.eventId !== r.cutoffId && a.id === replayKeys(a.game, r).id &&
      (a.lesson == null || (r.revealed && typeof a.lesson === "string" && a.lesson.length <= 240));
  }
  const branchRefKeys = ["sourceHash","gameId","revisionId","mapRevision","cutoffId","eventId"];
  function makeBranch(game, ref, plan, created) {
    if (!GAMES.includes(game) || !Number.isSafeInteger(created) || created < 0 ||
        !branchRefKeys.every(k => typeof ref?.[k] === "string" && /^[a-zA-Z0-9_.:-]{1,200}$/.test(ref[k])) ||
        ref.gameId !== game + "-" + ref.sourceHash || ref.cutoffId === ref.eventId ||
        ref.cutoffId === "all" || ["start","all"].includes(ref.eventId)) {
      throw new Error("The alternative needs a game, source revision, map revision and decision cutoff.");
    }
    const pin = Object.fromEntries(branchRefKeys.map(k => [k,ref[k]]));
    const branches = node ? require("./game_branch.js") : root.WHGameBranch;
    const records = node ? require("./game_record.js") : root.WHGameRecord;
    const input = branches.normalizePlan(plan);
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
  function bundle(game, idx = root.IDX) {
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
  const newer = (a, b) => ((b?.updated || 0) > (a?.updated || 0) ? b : a);
  function merge(a, b) {
    const out = clone(a || empty());
    if (!b) return out;
    out.branches ||= {};
    mergeBranches(out.branches, b.branches);
    for (const [id, x] of Object.entries(b.attempts || {})) {
      const y = out.attempts[id];
      if (x.replay && y?.replay) {
        // An AI review may arrive independently of the local reveal or lesson.
        // Merge only those one-way transitions for the very same commitment.
        if (x.id !== y.id || ["revisionId", "eventId", "mapRevision", "cutoffId"].some(k => x.replay[k] !== y.replay[k])) continue;
        const a = y.compact && !x.compact ? clone(x) : y;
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
      if (!y || x.first < y.first) out.exposure[k] = clone(x);
    }
    // An attempt and its profile sync independently. An interrupted profile
    // write must not make an existing attempt count as a new decision.
    for (const a of Object.values(out.attempts)) if (a.replay) {
      const {id, revision} = replayKeys(a.game, a.replay);
      out.exposure["id:" + id] ||= {first:a.at, attemptId:a.attemptId};
      out.exposure[revision] ||= {first:a.at};
    }
    for (const [id, x] of Object.entries(b.armies || {})) {
      const y = out.armies[id];
      if (!y) { out.armies[id] = clone(x); continue; }
      const versions = new Map(y.versions.map(v => [v.v, v]));
      for (const v of x.versions || []) if (!versions.has(v.v)) versions.set(v.v, clone(v));
      out.armies[id] = {...clone(newer(y, x)), versions: [...versions.values()].sort((p, q) => p.v - q.v)};
    }
    out.notes = out.notes || {}; out.experiments = out.experiments || {}; out.playbooks = out.playbooks || {};
    for (const kind of ["games", "assignments", "notes", "experiments", "playbooks"]) for (const [id, x] of Object.entries(b[kind] || {}))
      out[kind][id] = clone(newer(out[kind][id], x));
    out.profile = clone(newer(out.profile, b.profile || null) || out.profile);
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
    }
    for (const [id, a] of Object.entries(rec.armies))
      if (!isObj(a) || a.id !== id || !GAMES.includes(a.game) || !Array.isArray(a.versions) || !a.versions.length)
        return {ok: false, error: "A saved army is damaged."};
    for (const x of Object.values(rec.exposure)) if (!isObj(x) || !Number.isFinite(x.first)) return {ok: false, error: "The seen-positions list is damaged."};
    if (rec.notes !== undefined && (!isObj(rec.notes) || Object.values(rec.notes).some(n => !isObj(n) || typeof n.text !== "string"))) return {ok: false, error: "The unit notes are damaged."};
    for (const k of ["experiments", "playbooks"])
      if (rec[k] !== undefined && (!isObj(rec[k]) || Object.entries(rec[k]).some(([id, x]) => !isObj(x) || x.id !== id || !GAMES.includes(x.game))))
        return {ok: false, error: "The saved " + (k === "experiments" ? "list experiments are" : "playbooks are") + " damaged."};
    if (rec.branches !== undefined && (!isObj(rec.branches) ||
        Object.entries(rec.branches).some(([id,row]) => !readBranch(id,row))))
      return {ok:false, error:"A saved alternative or its replay reference is damaged."};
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
  function recommend(rec, game, items, now = Date.now(), limit = 6) {
    const rows = Object.values(rec.attempts).filter(a => a.game === game && a.source === "drill" && !a.focus && typeof a.ok === "boolean" && !disputed(a)).sort((a, b) => a.at - b.at);
    const seenId = new Set(Object.values(rec.attempts).filter(a => a.game === game).map(a => a.id));
    const fam = items.map(q => family(q));
    const out = [], taken = new Set();
    const push = (i, kind, reason) => { if (i >= 0 && !taken.has(i) && out.length < limit) { taken.add(i); out.push({index: i, kind, reason}); } };
    const bySkill = (skill, avoidId) => {
      const s = lc(skill), alt = NEAR[s];
      const pick = test => items.findIndex((q, i) => !taken.has(i) && !q.focus && test(lc(q.skill)) && q.id !== avoidId && !seenId.has(q.id));
      let i = pick(x => x === s);
      if (i < 0) i = items.findIndex((q, j) => !taken.has(j) && !q.focus && lc(q.skill) === s && q.id !== avoidId);
      if (i < 0 && alt && !items.some(q => lc(q.skill) === s)) i = pick(x => x === alt);
      return i;
    };
    const laterOk = r => rows.some(x => x !== r && x.at >= r.at && rows.indexOf(x) > rows.indexOf(r) && x.ok && lc(x.skill) === lc(r.skill));
    // 1. Follow-ups from a recorded game come first.
    for (const a of Object.values(rec.assignments).filter(a => a.game === game && !a.done).sort((a, b) => a.created - b.created)) {
      const g = rec.games[a.gameId];
      push(bySkill(a.skill), "game", "Follow-up from your game" + (g?.date ? " on " + g.date : "") + ": " + (str(a.note, 120) || a.skill) + ".");
    }
    // A self-reported gap can suggest an exercise, without creating a game
    // result, grading this decision or counting it towards tabletop evidence.
    const skills = {scoring:"Scoring", feasibility:"Timing", counterplay:game === "aos" ? "Priority" : "Counterplay", fallback:game === "aos" ? "Trading" : "Roles"};
    const replay = Object.values(rec.attempts).filter(a => a.game === game && a.replay && Object.hasOwn(skills, a.gap))
      .sort((a,b) => b.at - a.at).find(a => !rows.some(r => r.at > a.at && r.ok && r.skill === skills[a.gap]));
    if (replay) push(bySkill(skills[replay.gap]), "replay", "Your replay lesson · " + str(replay.lesson, 160));
    // 2. Confident misses, then 3. misses whose revisit is due.
    const misses = rows.filter(r => !r.ok && !laterOk(r)).reverse();
    for (const r of misses.filter(r => (r.confidence ?? 0) >= 75))
      push(bySkill(r.skill, r.id), "confident", "You were " + r.confidence + "% sure and missed “" + (r.title || r.skill) + "” on " + day(r.at) + ".");
    for (const r of misses.filter(r => now - r.at >= DUE_AFTER))
      push(bySkill(r.skill, r.id), "due", "You missed “" + (r.title || r.skill) + "” on " + day(r.at) + ". A revisit is due.");
    // 4. A solved first position earns its changed fact after a delay.
    for (const r of rows.filter(r => r.ok && !r.variant && now - r.at >= DUE_AFTER).reverse()) {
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
    fam.forEach((f, i) => { if (!items[i].focus && !rec.exposure["f:" + f]) push(i, "new", "New position type: " + items[i].skill + (items[i].variant ? " with a changed fact." : ".")); });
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
    const tally = () => ({newOk: 0, newN: 0, famOk: 0, famN: 0, retries: 0, confidentMiss: 0, legacyOk: 0, legacyN: 0});
    for (const a of drills) {
      const t = skills.get(a.skill) || tally();
      skills.set(a.skill, t);
      if (a.legacy) { t.legacyN++; if (a.ok) t.legacyOk++; continue; }
      if (a.seen === "retry") t.retries++;
      else if (a.seen === "familiar") { t.famN++; if (a.ok) t.famOk++; }
      else { t.newN++; if (a.ok) t.newOk++; }
      if (!a.ok && (a.confidence ?? 0) >= 75) t.confidentMiss++;
    }
    const games = Object.values(rec.games).filter(g => g.game === game);
    return {skills: [...skills].map(([skill, t]) => ({skill, ...t})).sort((a, b) => a.skill.localeCompare(b.skill)),
      total: all.length, disputed: all.filter(disputed).length, legacy: all.filter(a => a.legacy).length, compacted: all.filter(a => a.compact).length,
      games: games.length, goals: games.filter(g => g.goal).length,
      goalsMet: games.filter(g => g.goalMet === "yes").length, goalsRated: games.filter(g => g.goalMet && g.goalMet !== "unsure").length,
      bookmarks: games.reduce((n, g) => n + (g.bookmarks?.length || 0), 0),
      followUps: Object.values(rec.assignments).filter(a => a.game === game).length,
      followUpsDone: Object.values(rec.assignments).filter(a => a.game === game && a.done).length};
  }

  // ---------- the store ----------
  function create(opts = {}) {
    const now = opts.now || (() => Date.now());
    let rec = empty(), storage = opts.storage === undefined ? (() => { try { return root.localStorage; } catch (_) { return null; } })() : opts.storage;
    let remote = null, remoteState = "off", lastSync = null, localSaved = false;
    const dirty = new Set(), deleted = new Set();
    const listeners = new Set();
    const notify = () => { listeners.forEach(f => { try { f(); } catch (_) {} }); if (root.dispatchEvent && typeof root.Event === "function") root.dispatchEvent(new root.Event("pip-record")); };

    function writeLocal() {
      localSaved = false;
      if (!storage) return false;
      try {
        // Another open tab may have saved an alternative since we loaded.
        const previous = storage.getItem(LOCAL_KEY);
        if (previous) {
          try { mergeBranches(rec.branches, JSON.parse(previous)?.branches); } catch (_) {}
        }
        storage.setItem(LOCAL_KEY, JSON.stringify(rec));
        localSaved = true;
      } catch (_) {}
      return localSaved;
    }
    function loadLocal() {
      if (!storage) return;
      try {
        const data = JSON.parse(storage.getItem(LOCAL_KEY));
        if (data && validate(data).ok) { rec = merge(empty(), data); localSaved = true; }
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
    function save() {
      compact(rec);
      const ok = writeLocal();
      flush();
      notify();
      return ok;
    }

    // Attempts and saved alternatives sync independently of the profile.
    let flushing = null, again = false;
    function docs() {
      const out = [];
      for (const k of dirty) {
        if (k === "profile") { const {attempts, branches, ...rest} = rec; out.push(["profile", rest, k]); }
        else if (k.startsWith("att:") && rec.attempts[k.slice(4)]) out.push(["att-" + k.slice(4), rec.attempts[k.slice(4)], k]);
        else if (k.startsWith("branch-") && rec.branches[k]) out.push([k, rec.branches[k], k]);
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
            for (const [k, v] of batch) await remote.col.doc(k).set(JSON.parse(JSON.stringify(v)));
            for (const k of gone) await remote.col.doc(k).delete();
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
        remote = {col};
        remoteState = "loading"; notify();
        const snap = await col.get();
        const got = empty();
        for (const d of snap.docs || []) {
          const v = d.data();
          if (d.id === "profile" && isObj(v)) Object.assign(got, {...v, attempts: got.attempts, branches: got.branches});
          else if (d.id.startsWith("att-") && isObj(v) && v.attemptId) got.attempts[v.attemptId] = v;
          else if (d.id.startsWith("branch-")) mergeBranches(got.branches, {[d.id]:v});
        }
        rec = merge(rec, got);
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

    const api = {
      ready: true,
      init() { loadLocal(); const n = migrateLegacy(); if (n || dirty.size) writeLocal(); return n; },
      connect,
      onChange(f) { listeners.add(f); return () => listeners.delete(f); },
      status() {
        return {local:localSaved, remote:remoteState, lastSync, migrated:rec.migrated};
      },
      savedLabel() {
        return remoteState === "synced" ? "Saved to your private record" : remoteState === "error" ? "Saved on this device · sync failed" :
          api.status().local ? "Saved on this device" : "Session only";
      },
      record: () => clone(rec),
      attempts(game) { return Object.values(rec.attempts).filter(a => a.game === game).sort((a, b) => a.at - b.at).map(clone); },
      seen(q) { return !!rec.exposure["f:" + family(q)]; },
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
      branches(game, ref) {
        const keys = ref && branchRefKeys.filter(k => Object.hasOwn(ref,k));
        if (!GAMES.includes(game) || (ref && !keys.length)) return [];
        return Object.values(rec.branches).filter(b => b.game === game &&
          (!keys || keys.every(k => b.ref[k] === ref[k])))
          .sort((a,b) => b.created - a.created || a.id.localeCompare(b.id)).map(clone);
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
        if (!GAMES.includes(game) || typeof entry.id !== "string" || !entry.id || (entry.replay && !validReplay(entry))) return null;
        const attemptId = str(entry.attemptId, 120) || newId("a");
        const fam = meta.title ? family({skill: entry.skill, title: meta.title, variant: meta.variant}) : null;
        const sawId = !!rec.exposure["id:" + entry.id], sawFam = fam && !!rec.exposure["f:" + fam];
        const seen = sawId ? "retry" : entry.replay ? (entry.replay.previouslySeen ? "viewed" : "new") :
          sawFam ? "familiar" : fam ? "new" : "unknown";
        const army = meta.army && rec.armies[meta.army.id] ? {id: meta.army.id, v: meta.army.v} : null;
        const a = {...clone(entry), attemptId, at: num(entry.at) ?? now(), seen, family: fam, title: str(meta.title, 120) || null,
          variant: meta.variant ? 1 : 0, bundle: meta.bundle || bundle(game), army};
        rec.attempts[attemptId] = a;
        if (entry.replay) {
          a.retry = sawId;
          rec.exposure[replayKeys(game, entry.replay).revision] ||= {first: a.at};
        }
        if (!sawId) rec.exposure["id:" + entry.id] = {first: a.at, attemptId};
        if (fam && !sawFam) rec.exposure["f:" + fam] = {first: a.at, attemptId};
        dirty.add("att:" + attemptId);
        // A matching attempt closes the oldest open follow-up for that skill.
        if (entry.source === "drill" && !entry.focus) {
          const open = Object.values(rec.assignments).filter(x => x.game === game && !x.done && lc(x.skill) === lc(entry.skill)).sort((x, y) => x.created - y.created)[0];
          if (open) { open.done = {attemptId, at: a.at, ok: entry.ok ?? null}; open.updated = now(); dirty.add("profile"); }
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
        a.dispute = {reason: str(value.reason, 20) || "other", note: str(value.note, 300) || "", at: now(), status: "open"};
        dirty.add("att:" + attemptId); dirty.add("profile"); save();
        return true;
      },
      withdraw(attemptId) {
        const a = rec.attempts[attemptId];
        if (!a || !disputed(a)) return false;
        a.dispute = {...a.dispute, status: "withdrawn", closed: now()};
        dirty.add("att:" + attemptId); dirty.add("profile"); save();
        return true;
      },
      disputes(game) { return Object.values(rec.attempts).filter(a => a.game === game && disputed(a)).map(clone); },
      // Armies
      armies(game) { return Object.values(rec.armies).filter(a => !game || a.game === game).map(clone); },
      active(game) { const id = rec.profile.active?.[game]; return id && rec.armies[id] ? clone(rec.armies[id]) : null; },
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
        rec.profile.updated = t;
        dirty.add("profile"); save();
        return clone(army);
      },
      setActive(game, id) { if (!rec.armies[id] || rec.armies[id].game !== game) return false; rec.profile.active = {...rec.profile.active, [game]: id}; rec.profile.updated = now(); dirty.add("profile"); save(); return true; },
      // Find the saved army version whose list matches the text on screen.
      armyFor(game, faction, text) {
        const t = String(text || "").trim();
        for (const a of Object.values(rec.armies)) if (a.game === game && norm(a.faction) === norm(faction)) {
          const v = a.versions.find(x => x.text === t);
          if (v) return {id: a.id, v: v.v};
        }
        return null;
      },
      // Games and follow-ups
      setNextGame(game, x) {
        if (!GAMES.includes(game)) return false;
        rec.profile.nextGame = {...rec.profile.nextGame, [game]: x ? {date: str(x.date, 10), opponent: str(x.opponent, 80), gameId: str(x.gameId, 80)} : null};
        rec.profile.updated = now(); dirty.add("profile"); save(); return true;
      },
      saveGame(x) {
        if (!GAMES.includes(x.game)) return null;
        const t = now(), id = x.id && rec.games[x.id] ? x.id : newId("game"), old = rec.games[id] || {bookmarks: [], created: t};
        rec.games[id] = {...old, id, game: x.game, date: str(x.date, 10) || day(t), opponent: str(x.opponent, 80), mission: str(x.mission, 80),
          goal: str(x.goal, 200), result: ["win", "loss", "draw", ""].includes(x.result) ? x.result : old.result || "",
          goalMet: ["yes", "partly", "no", "unsure", ""].includes(x.goalMet) ? x.goalMet : old.goalMet || "",
          army: x.army || old.army || (rec.profile.active?.[x.game] ? {id: rec.profile.active[x.game], v: rec.armies[rec.profile.active[x.game]]?.versions.slice(-1)[0]?.v} : null),
          updated: t};
        if (x.next) rec.profile.nextGame = {...rec.profile.nextGame, [x.game]: {date: rec.games[id].date, opponent: rec.games[id].opponent, gameId: id}};
        rec.profile.updated = t;
        dirty.add("profile"); save();
        return clone(rec.games[id]);
      },
      games(game) { return Object.values(rec.games).filter(g => !game || g.game === game).sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created).map(clone); },
      bookmark(gameId, b) {
        const g = rec.games[gameId];
        if (!g || !str(b.did, 400) || !str(b.skill, 60)) return null;
        const t = now(), mark = {at: t, round: str(String(b.round ?? ""), 10), phase: str(b.phase, 40), score: str(b.score, 40),
          did: str(b.did, 400), alternative: str(b.alternative, 400), known: str(b.known, 400), unknown: str(b.unknown, 400), skill: str(b.skill, 60)};
        g.bookmarks = [...(g.bookmarks || []), mark].slice(-20); g.updated = t;
        const a = {id: newId("follow"), game: g.game, gameId, skill: mark.skill, note: mark.did, created: t, done: null, updated: t};
        rec.assignments[a.id] = a;
        dirty.add("profile"); save();
        return clone(a);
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
      experiments(game) { return Object.values(rec.experiments || {}).filter(x => !game || x.game === game).sort((a, b) => b.updated - a.updated).map(clone); },
      saveExperiment(x) {
        if (!isObj(x) || !GAMES.includes(x.game) || !str(x.hypothesis, 400) || !str(x.before, 20000) || !str(x.after, 20000)) return null;
        rec.experiments = rec.experiments || {};
        const old = x.id && rec.experiments[x.id], t = now();
        if (!old && Object.keys(rec.experiments).length >= 40) return null;
        const e = {id: old ? old.id : newId("x"), game: x.game, faction: str(x.faction, 80), title: str(x.title, 120) || str(x.hypothesis, 60),
          hypothesis: str(x.hypothesis, 400), target: str(x.target, 400), before: str(x.before, 20000), after: str(x.after, 20000),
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
      // Matchup playbooks (R5): your plan first, then both turn-order branches,
      // a failure plan, the endgame task and the facts you have not checked.
      playbooks(game) { return Object.values(rec.playbooks || {}).filter(x => !game || x.game === game).sort((a, b) => b.updated - a.updated).map(clone); },
      savePlaybook(x) {
        if (!isObj(x) || !GAMES.includes(x.game) || !str(x.opponent, 120) || !str(x.plan, 600)) return null;
        rec.playbooks = rec.playbooks || {};
        const old = x.id && rec.playbooks[x.id], t = now();
        if (!old && Object.keys(rec.playbooks).length >= 40) return null;
        const f = k => str(x[k], 600);
        const b = {id: old ? old.id : newId("p"), game: x.game, opponent: str(x.opponent, 120), opponentId: str(x.opponentId, 40), army: isObj(x.army) ? {id: str(x.army.id, 80), v: num(x.army.v)} : null,
          plan: f("plan"), firstOpen: f("firstOpen"), firstReply: f("firstReply"), firstRevise: f("firstRevise"),
          secondOpen: f("secondOpen"), secondReply: f("secondReply"), secondRevise: f("secondRevise"),
          failure: f("failure"), endgame: f("endgame"), unverified: f("unverified"), focus: str(x.focus, 40), bundle: bundle(x.game), created: old ? old.created : t, updated: t};
        rec.playbooks[b.id] = b; dirty.add("profile"); save();
        return clone(b);
      },
      removePlaybook(id) { if (!rec.playbooks?.[id]) return false; delete rec.playbooks[id]; dirty.add("profile"); save(); return true; },
      assignments(game) { return Object.values(rec.assignments).filter(a => !game || a.game === game).sort((a, b) => a.created - b.created).map(clone); },
      recommend(game, items, limit) { return recommend(rec, game, items, now(), limit); },
      progress(game) { return progress(rec, game); },
      // Backup
      exportText() { return JSON.stringify({format: FORMAT, exportedAt: new Date(now()).toISOString(), record: rec}, null, 1); },
      importText(text) {
        let data;
        try { data = JSON.parse(text); } catch (_) { return {ok: false, error: "The file is not valid JSON. Nothing was changed."}; }
        if (!isObj(data) || data.format !== FORMAT) return {ok: false, error: "This is not a coaching record backup. Nothing was changed."};
        const v = validate(data.record);
        if (!v.ok) return {ok: false, error: v.error + " Nothing was changed."};
        const before = Object.keys(rec.attempts).length, beforeArmies = Object.keys(rec.armies).length, beforeGames = Object.keys(rec.games).length;
        const priorBranches = rec.branches;
        rec = merge(rec, data.record);
        for (const branch of Object.values(rec.branches)) {
          if (!priorBranches[branch.id] || branch.created < priorBranches[branch.id].created) {
            deleted.delete(branch.id);
            dirty.add(branch.id);
          }
        }
        for (const id of Object.keys(rec.attempts)) dirty.add("att:" + id);
        dirty.add("profile"); save();
        return {ok: true, attempts: Object.keys(rec.attempts).length - before, armies: Object.keys(rec.armies).length - beforeArmies,
          games: Object.keys(rec.games).length - beforeGames};
      },
      eraseAll() {
        for (const id of Object.keys(rec.attempts)) deleted.add("att-" + id);
        for (const id of Object.keys(rec.branches)) deleted.add(id);
        deleted.add("profile");
        rec = empty(); rec.migrated = {at: now(), count: 0, erased: true};
        dirty.clear();
        if (storage) { try { storage.removeItem(LOCAL_KEY); for (const g of GAMES) storage.removeItem("pip-practice-v1-" + g); } catch (_) {} }
        writeLocal(); flush(); notify();
        return true;
      }
    };
    return api;
  }

  const lib = {create, empty, family, disputed, bundle, parseLines, assignIds, merge, validate, compact, recommend, progress, SCHEMA, FORMAT, LOCAL_KEY};
  if (node) module.exports = lib;
  else {
    const store = create();
    store.init();
    root.WHRecord = Object.assign(store, {lib});
    // Inside the Claude viewer, sync with the signed-in person's private documents.
    if (typeof root.claude !== "undefined" && root.claude?.use) {
      const dbp = Promise.resolve().then(() => root.claude.use("db")).catch(() => null);
      const up = Promise.resolve().then(() => root.claude.use("user")).catch(() => null);
      store.connect(dbp, up);
    }
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
