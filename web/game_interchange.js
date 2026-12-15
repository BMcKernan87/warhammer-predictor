/* coach-replay v1 and v2 carry resolved VTT simulation data. The exporter replays the
 * recording. Here we check transport, shape, references and chronology only.
 * Never execute a command, draw dice or infer an objective award. */
(function (root) {
  "use strict";
  const MAX_BYTES = 16000000;
  const systems = {
    "40k": {rules:"40k-11e-autonomous-practice-1", domain:"40k-11e-practice-4", units:4, models:5,
      phases:["command","movement","shooting","charge","fight"]},
    aos: {rules:"aos-4e-autonomous-practice-15", domain:"aos-4e-practice-9", units:8, models:20,
      phases:["start","hero","movement","shooting","charge","combat","end"]}
  };
  const check = (test, why) => { if (!test) throw new Error(why); };
  const object = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const fields = (v, keys) => object(v) && Object.keys(v).every(k => keys.includes(k));
  const label = (v, limit) => typeof v === "string" && v.trim() && v.length <= limit;
  const rows = (v, max, min = 0) => Array.isArray(v) && v.length >= min && v.length <= max;
  const id = v => typeof v === "string" && /^[a-zA-Z0-9_.:-]{1,64}$/.test(v);
  const side = v => v === "A" || v === "B";
  const num = (v, low, high) => Number.isFinite(v) && v >= low && v <= high;
  const integer = (v, low, high) => Number.isInteger(v) && num(v, low, high);
  const totals = v => fields(v, ["A","B"]) && integer(v.A,0,10000) && integer(v.B,0,10000);
  const point = p => rows(p,2,2) && num(p[0],0,60) && num(p[1],0,44);
  const same = (a,b) => a === b || (!!a && !!b && a[0] === b[0] && a[1] === b[1]);
  const route = (path, from, to) => rows(path,51,2) && path.every(point) && same(path[0],from) && same(path.at(-1),to);
  const unique = list => new Set(list).size === list.length;

  // Same sorted, UTF-16 FNV-1a as the exporter. Accidental edits only.
  function checksum(data) {
    const s = JSON.stringify(data, (_,v) => object(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return (h >>> 0).toString(16).padStart(8,"0");
  }
  function read(input) {
    const text = typeof input === "string" ? input : JSON.stringify(input, (_,v) => {
      check(typeof v !== "number" || Number.isFinite(v), "Non-finite replay number.");
      return v;
    });
    check(text && text.length <= MAX_BYTES && new TextEncoder().encode(text).length <= MAX_BYTES, "Coach replay exceeds 16 MB.");
    try { return JSON.parse(text); } catch (_) { throw new Error("Invalid replay JSON."); }
  }

  function validateUnit(u, prev, f, cfg, modelIds) {
    check(fields(u,["id","name","side","pos","status","healthRemaining","modelsRemaining","modelsLost","allocatedDamage","models"]) &&
      id(u.id) && side(u.side) && label(u.name,120) && rows(u.models,cfg.models,1), "Invalid unit or model count.");
    check(!prev || (u.side === prev.side && u.name === prev.name && u.models.length === prev.models.length), "Unit identity changed.");
    for (const m of u.models) {
      check(fields(m,["id","pos","hp","maxHp","base","path"]) && id(m.id) && !modelIds.has(m.id) && point(m.pos) &&
        integer(m.maxHp,1,1000) && integer(m.hp,0,m.maxHp), "Invalid model ID, position or health.");
      modelIds.set(m.id,u.id);
      const b = m.base, old = prev?.models.find(x => x.id === m.id);
      check(fields(b,["widthMm","heightMm","shape"]) && num(b.widthMm,5,300) && num(b.heightMm,5,300) &&
        (b.shape === "round" ? b.widthMm === b.heightMm : cfg === systems.aos && b.shape === "oval"), "Invalid model base.");
      const rx = b.widthMm / 50.8, ry = b.heightMm / 50.8;
      check(num(m.pos[0],rx-1e-7,60-rx+1e-7) && num(m.pos[1],ry-1e-7,44-ry+1e-7), "Model base outside board.");
      check(!prev || (old && old.maxHp === m.maxHp && b.shape === old.base.shape && b.widthMm === old.base.widthMm &&
        b.heightMm === old.base.heightMm), "Model identity changed.");
      if (m.path !== undefined) check(u.id === f.unitId && route(m.path,old?.pos,m.pos), "Invalid model route.");
    }
    const living = u.models.filter(m => m.hp > 0);
    check(u.modelsRemaining === living.length && u.modelsLost === u.models.length - living.length &&
      (cfg === systems.aos ? integer(u.allocatedDamage,0,living.length ? u.models[0].maxHp-1 : 0) : u.allocatedDamage === undefined) &&
      integer(u.healthRemaining,living.length,1000*u.models.length) &&
      u.healthRemaining === living.reduce((n,m) => n + m.hp,0) - (u.allocatedDamage || 0), "Inconsistent health or losses.");
    // Validate the supplied centre, never use it to derive model positions.
    check(living.length ? u.status === "active" && point(u.pos) && u.pos.every((x,k) =>
      Math.abs(x - living.reduce((n,m) => n + m.pos[k],0) / living.length) < 1e-7) :
      u.status === "destroyed" && u.pos === null, "Invalid unit position or status.");
  }

  const d6 = n => integer(n,1,6);
  const flags = ["mortalDamage","automaticHit","automaticWound","bonusHit","criticalWound","devastatingWound"];
  const rolls = ["originalHit","originalWound","originalSave","woundReroll","hitReroll","saveReroll"];
  const dieFields = ["weaponId","weaponName","attack","hit","wound","save","damage","saved","wardRolls","feelNoPainRolls",
    "attackingModelId","damagedModelId","damagedModelIds","coherencyRemovedModelIds",...flags,...rolls];
  function validateDice(f, models) {
    check(rows(f.draws,1000000) && f.draws.every(d => num(d,0,1) && d < 1) && rows(f.dice,15000), "Invalid dice or draws.");
    for (const d of f.dice) {
      check(fields(d,dieFields) && integer(d.attack,1,300) && integer(d.damage,0,10000) && typeof d.saved === "boolean" &&
        [d.hit,d.wound,d.save].every(n => n === null || d6(n)) && rows(d.wardRolls,10000) && d.wardRolls.every(d6) &&
        (d.feelNoPainRolls === undefined || (rows(d.feelNoPainRolls,10000) && d.feelNoPainRolls.every(d6))) &&
        (d.weaponId === undefined || label(d.weaponId,80)) && (d.weaponName === undefined || label(d.weaponName,80)) &&
        flags.every(k => d[k] === undefined || typeof d[k] === "boolean") && rolls.every(k => d[k] === undefined || d6(d[k])),
        "Invalid attack dice.");
      const defender = k => models.has(k) && (models.get(k) === f.targetId || f.targetIds?.includes(models.get(k)));
      check(d.attackingModelId === undefined || (models.has(d.attackingModelId) && models.get(d.attackingModelId) === f.unitId),
        "Unknown attacker model on die.");
      check(d.damagedModelId === undefined || defender(d.damagedModelId), "Unknown target model on die.");
      for (const k of ["damagedModelIds","coherencyRemovedModelIds"])
        check(d[k] === undefined || (rows(d[k],200) && unique(d[k]) && d[k].every(defender)), "Invalid models on die.");
    }
  }

  const shared = ["deployment","opening","phase-end","score","tactical","charge-roll","charge-end","fight"];
  const commands = {
    "40k":new Set([...shared,"40k-melee-move","morale","fight-stage"]),
    aos:new Set([...shared,...["objective-choice","priority-choice","run-roll","run-move","run-forfeit","retreat","charge-reroll",
      "reaction-pass","reaction-use","attack-resolve","rally","hero-rally-pass","at-the-double","redeploy","counter-charge",
      "covering-fire","covering-fire-pass","power-through","power-through-pass","hero-cast","prayer-roll","prayer-choice",
      "hero-unbind","rally-roll","rally-heal","hero-miscast-damage","hero-effect-reviewed"].map(k => "aos-"+k)])
  };
  function validateOrder(f, prev, cfg) {
    if (f.kind === "deployment") {
      check(f.phase === "deployment" && f.round === 0 && (!prev || prev.kind === "deployment"), "Invalid deployment order.");
      return;
    }
    const phases = cfg.phases, p = phases.indexOf(f.phase);
    check(p >= 0 && integer(f.round,1,5), "Invalid phase or round for this system.");
    if (!prev || prev.kind === "deployment") {
      check(f.kind === "opening" && p === 0 && f.round === 1, "Missing opening frame.");
      return;
    }
    check(f.kind !== "opening" && f.score.A >= prev.score.A && f.score.B >= prev.score.B, "Invalid opening or score order.");
    const q = phases.indexOf(prev.phase);
    // The AoS priority winner can elect the other army before the turn begins.
    if (prev.kind === "aos-priority-choice" && f.round === prev.round && !p && !q) return;
    const boundary = f.round !== prev.round || f.turn !== prev.turn;
    // Both AoS Hero and Shooting can have another reaction window after the
    // active side closes the phase. Only AoS permits back-to-back turns.
    const reaction = cfg === systems.aos && ["hero","shooting"].includes(f.phase);
    check(boundary ? prev.kind === "phase-end" && q === phases.length-1 && p === 0 && integer(f.round-prev.round,0,1) &&
      (cfg === systems.aos || prev.turn !== f.turn) : prev.kind !== "phase-end" ? p === q :
      p === q+1 || (reaction && p === q), "Out-of-order round, turn or phase.");
  }

  // Model inspection also reads restored records. Keep its supported versions
  // and checks on the same path as a fresh coach-replay import.
  function matchesVersion(game, vtt) {
    return ["40k","aos"].includes(game) &&
      (vtt?.version === 1 || (vtt?.version === 2 && vtt.movementVersion === 1)) &&
      vtt.rulesVersion === systems[game].rules && vtt.domainVersion === systems[game].domain;
  }
  function validateSimulationUnit(game, current, previous, actorId) {
    check(["40k","aos"].includes(game), "Unsupported game.");
    validateUnit(current, previous, {unitId:actorId}, systems[game], new Map());
  }
  // A v2 frame describes the board AFTER a command whose phase name belongs
  // to the previous state. The first AoS Hero close opens a reaction window.
  // Derive these gates from the prefix without looking ahead at the next turn.
  function movementWindow(game) {
    const spent = new Set();
    let closingHero = false;
    return f => {
      const actor = f.spatial?.unitId || f.unitId;
      let active = f.phase === "movement";
      if (f.kind === "phase-end") {
        spent.clear();
        active = game === "aos" ? f.phase === "hero" && closingHero : f.phase === "command";
        closingHero = f.phase === "hero" && !closingHero;
      } else if (active && ["tactical","aos-run-move","aos-run-forfeit","aos-retreat","aos-at-the-double"].includes(f.kind))
        spent.add(actor);
      return {actor,active,spent};
    };
  }
  function checkMovement(game,f,u,m,window,prior) {
    const frame = f.sourceFrame || f.id;
    check(fields(m,["unitId","sourceFrame","profileRef","base","allowance","basis"]) &&
      m.unitId === u.id && m.sourceFrame === frame && num(m.base,0,1000) &&
      m.profileRef === "move-"+checksum([game,u.id,m.base]) &&
      (!prior || prior.profileRef === m.profileRef), "Invalid movement reference at " + frame + ".");
    if (m.basis === "unknown") {
      check(m.allowance === null, "An unavailable movement budget must stay unknown.");
      return;
    }
    check(window.active && u.side === f.turn && u.status === "active", "Movement budget outside the active window.");
    if (window.spent.has(u.id)) {
      check(m.basis === "spent" && m.allowance === 0, "Movement already spent.");
    } else if (f.kind === "aos-run-roll") {
      check(game === "aos" && u.id === window.actor && m.basis === "run" &&
        [1,2,3,4,5,6].some(d => m.allowance === m.base + d), "Invalid pending Run budget.");
    } else check(m.basis === "normal" && m.allowance === m.base, "Invalid normal movement budget.");
  }
  // Re-check the visible unit on restore. The original VTT import is validated
  // as a whole, but a portable reviewed map can be edited independently.
  function movementAt(g,step,unit) {
    const advance = movementWindow(g.game);
    let selected;
    for (let i=0;i<=step;i++) {
      const f = i ? g.events[i-1] : g.vtt.initial, window = advance(f);
      check(rows(f.movement,16,1), "Missing movement frame.");
      const rowsForUnit = f.movement.filter(m => m?.unitId === unit.id);
      const visible = f.kind !== "deployment" || window.actor === unit.id || !!selected;
      check(rowsForUnit.length === (visible ? 1 : 0), "Missing or duplicate movement reference.");
      if (!visible) continue;
      checkMovement(g.game,f,{...unit,status:"active"},rowsForUnit[0],window,selected);
      selected = rowsForUnit[0];
    }
    return {...selected};
  }
  function validate(data) {
    const rich = data?.version === 2;
    check(fields(data,["format","version","source","recordingId","checksum","game","domainVersion","rulesVersion","mission","board","sides","frames","winner",
      ...(rich ? ["movementVersion"] : [])]) && data.format === "coach-replay" &&
      (rich || data.version === 1) && data.source === "simulation", "Choose a VTT coach-replay v1 or v2 simulation.");
    const {checksum:claimed, ...body} = data, {board, frames, game, sides} = data;
    const cfg = systems[game];
    check(matchesVersion(game, data), "Unsupported game or VTT rules revision.");
    check(typeof data.recordingId === "string" && /^vtt-[0-9a-f]{8}$/.test(data.recordingId) && label(data.mission,200) &&
      fields(sides,["A","B"]) && [sides.A,sides.B].every(s => fields(s,["faction"]) && label(s.faction,80)), "Invalid recording ID, mission or sides.");
    check(fields(board,["width","height","units","origin","terrain"]) && board.units === "in" && board.origin === "upper-left" &&
      board.width === 60 && board.height === 44 && rows(board.terrain,24), "Expected a 60 × 44 inch board with upper-left origin.");
    for (const t of board.terrain) check(fields(t,["name","x","y","w","h",...(rich ? ["kind"] : [])]) &&
      (!rich || ["impassable","decorative"].includes(t.kind)) && label(t.name,80) && point([t.x,t.y]) &&
      Number.isFinite(t.w) && Number.isFinite(t.h) && t.w > 0 && t.h > 0 && point([t.x+t.w,t.y+t.h]), "Invalid terrain bounds.");
    check(rows(frames,817,2), "Replay must contain 2–817 frames.");
    const scored = new Set(), advance = movementWindow(game);
    for (const [i,f] of frames.entries()) {
      const prev = frames[i-1];
      check(fields(f,["id","round","turn","side","phase","kind","unitId","targetId","targetIds","event","result","path","dice","draws",
        "units","objectives","score","resources",...(rich ? ["movement"] : [])]) && f.id === "f"+i && side(f.turn) && side(f.side) && id(f.kind) &&
        label(f.event,400) && label(f.result,8000) && totals(f.score) && (f.resources === undefined || totals(f.resources)),
        "Invalid frame ID, turn, score or description at frame " + i + ".");
      check(commands[game].has(f.kind), "Unsupported action for this system.");
      validateOrder(f,prev,cfg);
      if (f.kind === "opening") check(frames.length-i <= 801, "Replay exceeds 800 VTT commands.");
      if (f.kind === "score") {
        const key = f.round+f.turn, other = f.turn === "A" ? "B" : "A";
        check(!scored.has(key) && f.phase === (game === "aos" ? "end" : "command") && f.score[other] === prev.score[other],
          "Duplicate or misplaced scoring frame.");
        scored.add(key);
      } else check(f.score.A === (prev?.score.A ?? 0) && f.score.B === (prev?.score.B ?? 0), "Score changed without a scoring frame.");
      check(rows(f.units,cfg.units*2,1) && rows(f.objectives,12,1), "Invalid unit or objective count.");
      const units = new Map(), models = new Map();
      for (const u of f.units) {
        validateUnit(u,prev?.units.find(x => x.id === u?.id),f,cfg,models);
        check(!units.has(u.id), "Duplicate unit ID.");
        units.set(u.id,u);
      }
      for (const k of ["A","B"]) {
        const count = f.units.filter(u => u.side === k).length;
        check(count <= cfg.units && (count || !f.round), "Invalid army size.");
      }
      check((!prev || prev.units.every(u => units.has(u.id))) && (f.kind === "deployment" ?
        f.units.length === i+1 && !prev?.units.some(u => u.id === f.unitId) && units.has(f.unitId) :
        !prev || prev.units.length === f.units.length), "Unit identity missing or changed.");
      if (rich) {
        check(rows(f.movement,units.size,units.size), "Missing movement data.");
        const window = advance(f);
        f.movement.forEach((m,j) => checkMovement(game,f,f.units[j],m,window,prev?.movement.find(p => p.unitId === m?.unitId)));
      }
      const actor = units.get(f.unitId);
      check((f.unitId === undefined || actor?.side === f.side) && (f.targetId === undefined || units.has(f.targetId)) &&
        (f.targetIds === undefined || (rows(f.targetIds,16,1) && unique(f.targetIds) && f.targetIds.every(x => units.has(x)))),
        "Unknown actor or target.");
      if (["tactical","charge-roll","charge-end","fight","aos-attack-resolve","aos-covering-fire","40k-melee-move","morale"].includes(f.kind))
        check(actor, "Missing acting unit.");
      if ((f.kind === "tactical" && f.phase === "shooting") || f.kind === "aos-attack-resolve" || f.kind === "aos-covering-fire")
        check(f.targetId, "Missing target.");
      if (f.path !== undefined) check(route(f.path,prev?.units.find(u => u.id === f.unitId)?.pos,actor?.pos), "Invalid unit route.");
      check(!prev || f.objectives.length === prev.objectives.length, "Objective missing.");
      for (const [j,o] of f.objectives.entries()) {
        const old = prev?.objectives[j];
        check(fields(o,["id","name","pos","owner"]) && o.id === "o"+(j+1) && label(o.name,80) && point(o.pos) &&
          (!old || (old.name === o.name && same(o.pos,old.pos))) && ["A","B","unknown"].includes(o.owner), "Invalid objective or control.");
      }
      validateDice(f,models);
    }
    const last = frames.at(-1), {A,B} = last.score;
    check(scored.size === last.round*2 && last.kind === "phase-end" && last.phase === cfg.phases.at(-1) && [3,5].includes(last.round) &&
      data.winner === (A === B ? "draw" : A > B ? "A" : "B"), "Incomplete replay or inconsistent result.");
    check(checksum(body) === claimed, "Replay checksum mismatch.");
  }

  // Keep pregame identities only. Movement and casualties can change a group's
  // centre for different reasons. Only a supplied route gets a route arrow.
  function convert(input) {
    const data = read(input);
    validate(data);
    const {recordingId, game, board, sides, frames, winner, rulesVersion, domainVersion, mission, version} = data;
    const roster = frames.find(f => f.kind === "opening").units;
    const army = k => ({faction:sides[k].faction, list:roster.filter(u => u.side === k).map(u => u.name)});
    const evidence = "VTT simulation · " + recordingId + " · inches from the upper left.";
    const spatial = {version:2, provenance:"simulation", width:board.width, height:board.height, evidence,
      units:roster.map(({id,name,side}) => ({id,name,side,status:"unknown",evidence:"Awaiting simulated placement."})),
      objectives:frames[0].objectives.map(({id,name,pos}) => ({id,name,pos,evidence})),
      terrain:board.terrain.map(t => ({...t,evidence})), observations:[]};
    const counts = ({A,B}) => ({a:A,b:B});
    const events = frames.map((f,i) => {
      const prior = frames[i-1], eventId = i ? f.id : "start";
      const sourceRef = recordingId + "/" + f.id;
      const proof = "Simulation · " + sourceRef;
      function observe(subjectId,kind,value) {
        spatial.observations.push({id:[f.id,kind,subjectId].join(":"),subjectId,kind,value,
          occurredAtEventId:eventId,availableAtEventId:eventId,sourceRef,sourceHash:recordingId,
          provenance:"simulation",precision:Array.isArray(value) ? "point" : "unknown",
          evidence:proof + (kind === "position" && value ? " · centre of surviving models" : "")});
      }
      const modelChanges = [];
      for (const u of f.units) {
        const old = prior?.units.find(x => x.id === u.id);
        if (u.status !== old?.status) observe(u.id,"status",u.status);
        if (!same(u.pos,old?.pos)) observe(u.id,"position",u.pos);
        const {modelsRemaining,modelsLost,healthRemaining,allocatedDamage} = u;
        if (!old || modelsRemaining !== old.modelsRemaining || healthRemaining !== old.healthRemaining ||
            allocatedDamage !== old.allocatedDamage) {
          observe(u.id,"health",{modelsRemaining,modelsLost,healthRemaining,...(game === "aos" ? {allocatedDamage} : {})});
        }
        // Full model state when anything changes. Include the first snapshot
        // after a route too, so a route cannot persist into the next action.
        if (!old || u.models.some((m,j) => {
          const p = old.models[j];
          return m.path || p.path || m.id !== p.id || m.hp !== p.hp || !same(m.pos,p.pos);
        })) modelChanges.push({unitId:u.id,models:u.models});
      }
      for (const [j,o] of f.objectives.entries())
        if (o.owner !== prior?.objectives[j].owner) observe(o.id,"control",o.owner);
      const actor = f.units.find(u => u.id === f.unitId), target = f.units.find(u => u.id === f.targetId);
      const action = {evidence:proof};
      if (actor) action.unitId = actor.id;
      if (target) action.targetId = target.id;
      if (f.path || actor?.models.some(m => m.path)) action.to = actor.pos;
      if (f.path) action.path = f.path;
      return {eventId,sourceFrame:f.id,kind:f.kind,round:f.round,turn:f.turn,side:f.side,phase:f.phase,
        unit:actor?.name || "",target:target?.name || "",event:f.event,result:f.result,score:counts(f.score),
        dice:f.dice,draws:f.draws,modelChanges,spatial:action,...(version === 2 ? {movement:f.movement} : {}),...(f.targetIds ? {targetIds:f.targetIds} : {}),
        ...(f.resources ? {resources:counts(f.resources)} : {})};
    });
    const [initial, ...rest] = events;
    return {game,simulation:true,source_hash:recordingId,source:"VTT simulation · " + recordingId,
      title:"Simulation · " + mission,armies:{A:army("A"),B:army("B")},spatial,
      deployment:"VTT simulation · " + initial.result,events:rest,
      final:{...events.at(-1).score,winner,verified:false,note:"VTT practice simulation."},
      vtt:{version,...(version === 2 ? {movementVersion:data.movementVersion} : {}),recordingId,checksum:data.checksum,rulesVersion,domainVersion,mission,initial}};
  }
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const array = x => Array.isArray(x) ? x : [];
  const coord = p => point(p) ? p.map(n => +n.toFixed(2) + "″").join(", ") : "Position unknown";
  function modelLine(m) {
    const at = m.hp === 0 ? "Removed" : "At " + coord(m.pos);
    const path = array(m.path).length ? " · Route " + m.path.map(coord).join(" → ") : "";
    return '<li>' + esc(m.id + " · " + at + " · " + m.hp + "/" + m.maxHp + " HP · " +
      m.base?.shape + " " + m.base?.widthMm + " × " + m.base?.heightMm + " mm" + path) + '</li>';
  }
  function dieLine(d) {
    const roll = (key,initial) => (d[initial] ? d[initial] + " → " : "") + (d[key] ?? "—");
    const data = [d.weaponName, "Attack " + d.attack, "hit " + roll("hit","originalHit"), "wound " + roll("wound","originalWound"),
      "save " + roll("save","originalSave"), "rolled damage " + d.damage];
    if (d.wardRolls?.length) data.push("ward " + array(d.wardRolls).join(", "));
    if (d.feelNoPainRolls?.length) data.push("Feel No Pain " + array(d.feelNoPainRolls).join(", "));
    return '<li>' + esc(data.filter(Boolean).join(" · ")) + '</li>';
  }
  // Rewind over model deltas, never forward. The original simulation and its
  // dice remain separate from any later hand-corrected group marker.
  function details(g, i, focusUnitId, snapshot) {
    if (!g?.simulation || !g.vtt || !Number.isInteger(i) || i < 0 || i > g.events?.length) return "";
    const at = n => n === 0 ? g.vtt.initial : g.events?.[n-1];
    const e = at(i);
    if (!e || e.eventId !== (i ? "f"+i : "start")) return "";
    const unit = array(g.spatial?.units).find(u => u?.id === (focusUnitId || e.spatial?.unitId));
    // Prefer the same validated snapshot as the diagram. Keep the standalone
    // text viewer available to callers without the model module.
    let models = array(snapshot?.models);
    for (let n = i; !snapshot && unit && n >= 0; n--) {
      const row = array(at(n)?.modelChanges).find(c => c?.unitId === unit.id);
      if (row) { models = array(row.models).filter(object); break; }
    }
    const dice = array(e.dice).filter(object), draws = array(e.draws).length;
    const movement = snapshot?.movement;
    const terrain = array(g.spatial?.terrain);
    return '<details class="pip-gmap-notes" data-vtt-details><summary>VTT simulation · Source models and dice</summary>' +
      '<p>' + esc(g.vtt.mission) + ' · ' + esc(g.vtt.rulesVersion) + ' · ' + esc(g.vtt.domainVersion) + '</p>' +
      '<p>The simulation places each marker at the centre of the surviving models. Source models keep their original simulated positions.</p>' +
      (unit ? '<b>' + esc(unit.name) + '</b>' + (models.length ? '<ul>' + models.map(modelLine).join("") + '</ul>' :
        '<p>' + esc(snapshot?.reason || "No placement recorded yet.") + '</p>') : '<p>Select a unit to inspect its models.</p>') +
      (movement ? '<p data-vtt-movement>'+esc("VTT · "+movement.sourceFrame+" · "+movement.profileRef+
        " · Profile "+movement.base+"″ · "+(movement.allowance === null ? "Current ground budget unknown" :
        "Ground budget "+movement.allowance+"″ ("+movement.basis+")"))+'</p>' : "")+
      (g.vtt.version === 2 && terrain.length ? '<p data-vtt-terrain>'+esc(terrain.map((t,n) =>
        "T"+(n+1)+" · "+t.name+" · "+t.kind).join(" / "))+'</p>' : "")+
      (g.game === "aos" ? '<p>Allocated damage belongs to the unit and is tracked separately from model HP.</p>' : "") +
      (e.resources ? '<p>Command points · A ' + esc(e.resources.a) + ' · B ' + esc(e.resources.b) + '</p>' : "") +
      `<p>${draws} random draw${draws === 1 ? '' : 's'} · ${dice.length} attack record${dice.length === 1 ? '' : 's'} this step</p>` +
      (dice.length ? '<ul>' + dice.map(dieLine).join("") + '</ul>' : "") +
      '<p class="src">The VTT exporter replays the recording. Pip checks the file, references, frame order and board bounds. A matching checksum cannot establish origin or tabletop legality.</p></details>';
  }

  const api = {convert,details,MAX_BYTES,matchesVersion,validateSimulationUnit,movementAt};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameInterchange = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
