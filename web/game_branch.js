/* One hypothetical order evaluated against the visible replay prefix. Distances
 * are between map markers. Movement, attacks, reactions and scoring require a
 * rules context that a transcript or resolved VTT recording does not supply. */
(function (root) {
  "use strict";
  const regionNames = new Map([
    ["a-deployment", "A deployment"], ["left", "Left region"], ["centre", "Centre region"],
    ["right", "Right region"], ["b-deployment", "B deployment"]
  ]);
  const verbs = {hold:"Hold position", move:"Move", target:"Choose target", activate:"Activate next"};
  const fields = ["kind", "unitId", "destination", "targetId", "objectiveId", "resource", "reply", "assumption"];
  const validId = value => typeof value === "string" && /^[a-zA-Z0-9_.:-]{1,64}$/.test(value);
  const present = value => value != null && value !== "";
  const dictionary = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const point = value => Array.isArray(value) && value.length === 2 && Number.isFinite(value[0]) && value[0] >= 0 && Number.isFinite(value[1]) && value[1] >= 0;
  const requireThat = (test, message) => { if (!test) throw new Error(message); };

  // This branch compares source formations. Never coerce a reviewed group
  // marker, region or old worksheet into a measured model position.
  function formationPlan(input,game) {
    const exact = (o,keys) => dictionary(o) && Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o,k));
    const budget = v => Number.isFinite(v) && v >= 0 && v <= 1006;
    const direction = v => Number.isInteger(v) && v >= 0 && v < 8;
    const length = n => Number.isInteger(n) && n >= 1 && n <= 12;
    const route = r => exact(r,["dir","length","bend"]) && direction(r.dir) && length(r.length) &&
      Number.isInteger(r.bend) && Math.abs(r.bend) <= 12;
    const {unitId,trial:t} = input;
    const fields = ["version","objectiveId","foeId","budget","a","b","reply"];
    if (t?.version === 2) fields.push("fallback","scoring");
    requireThat(exact(input,["kind","unitId","trial"]) && validId(unitId) &&
      exact(t,fields) && [1,2].includes(t.version) &&
      (t.objectiveId === "" || validId(t.objectiveId)) && (t.foeId === "" || validId(t.foeId)) &&
      t.foeId !== unitId && budget(t.budget) && route(t.a) && (t.b === null || route(t.b)) &&
      (t.reply === null || (t.foeId && exact(t.reply,["dir","length","budget"]) &&
        direction(t.reply.dir) && length(t.reply.length) && budget(t.reply.budget))),
      "Check the formation, routes and available movement.");
    const trial = {...t,a:{...t.a},b:t.b && {...t.b},reply:t.reply && {...t.reply}};
    if (t.version === 2) {
      const api = typeof module !== "undefined" && module.exports ? require("./game_checkpoint.js") : root.WHGameCheckpoint;
      const scoring = api?.normalizeFacts(t.scoring,game);
      requireThat(scoring && (t.objectiveId || !Object.keys(scoring).length) &&
        typeof t.fallback === "string" && t.fallback.length <= 180 && t.fallback.trim() === t.fallback &&
        (!t.fallback || t.reply), "Check the saved scoring assumptions and response.");
      trial.scoring = scoring;
    }
    return {kind:"formation",unitId,trial};
  }
  function normalizePlan(input,game) {
    if (input?.kind === "formation") return formationPlan(input,game);
    if (input?.kind === "sequence") {
      const api = typeof module !== "undefined" && module.exports ? require("./game_sequence.js") : root.WHGameSequence;
      return api.normalizePlan(input,game);
    }
    requireThat(dictionary(input) && Object.keys(input).every(key => fields.includes(key)), "Unrecognized alternative plan.");
    requireThat(typeof input.kind === "string" && Object.hasOwn(verbs,input.kind) && validId(input.unitId), "Select an order and a unit.");
    const plan = {kind:input.kind, unitId:input.unitId};
    if (plan.kind === "move") {
      const to = input.destination;
      requireThat(dictionary(to) && Object.keys(to).length === 1, "Choose one destination.");
      if (Object.hasOwn(to,"pos")) {
        requireThat(point(to.pos), "Enter two finite coordinates in inches.");
        plan.destination = {pos:[...to.pos]};
      } else {
        requireThat(regionNames.has(to.region), "Choose a known map region.");
        plan.destination = {region:to.region};
      }
    } else requireThat(input.destination == null, "Only a move can set a destination.");
    if (plan.kind === "target") {
      requireThat(validId(input.targetId) && input.targetId !== input.unitId, "Choose an opposing target.");
      plan.targetId = input.targetId;
    } else requireThat(!present(input.targetId), "Only a target order can set a target.");
    if (present(input.objectiveId)) {
      requireThat(validId(input.objectiveId), "Choose an objective from the map.");
      plan.objectiveId = input.objectiveId;
    }
    for (const field of ["resource","reply","assumption"]) {
      if (!present(input[field])) continue;
      requireThat(typeof input[field] === "string" && input[field].length <= 300, "Keep each note to 300 characters.");
      const value = input[field].trim();
      if (value) plan[field] = value;
    }
    return plan;
  }

  function entity(list, id) {
    if (!id) return null;
    const hits = list.filter(item => item.id === id);
    return hits.length === 1 ? hits[0] : null;
  }
  function nameOf(item, peers) {
    if (!item) return "Unresolved";
    return peers.some(other => other.id !== item.id && other.name === item.name)
      ? item.name + " [" + item.id + "]" : item.name;
  }
  function knownPosition(item, frame) {
    if (!item || (item.status && item.status !== "active")) return {};
    if (frame.mode === "measured" && point(item.pos) && item.pos[0] <= frame.width && item.pos[1] <= frame.height)
      return {pos:[...item.pos]};
    return regionNames.has(item.region) ? {region:item.region} : {};
  }
  const displayInches = n => Number(n.toFixed(2)) + "″";
  function place(position) {
    if (position.pos) return "(" + position.pos.map(displayInches).join(", ") + ")";
    return regionNames.get(position.region) || "Position unknown";
  }
  function observedPlace(item, frame) {
    if (item && ["reserve","destroyed"].includes(item.status)) return item.status === "reserve" ? "In reserve" : "Destroyed";
    const pos = knownPosition(item,frame);
    const value = place(pos);
    if (!pos.pos && !pos.region) return value;
    const step = Number.isInteger(item.observedAt) ? ", step " + (item.observedAt + 1) : "";
    return value + " (" + (item.locationKind || "source") + step + ")";
  }
  function context(view, input, side) {
    const frame = view?.frame;
    requireThat(["40k","aos"].includes(view?.game) && view.game === frame?.system, "Choose a supported replay.");
    const plan = normalizePlan(input,view.game);
    requireThat(!["formation","sequence"].includes(plan.kind), "Open this plan in the source model inspector.");
    const unit = entity(frame.units,plan.unitId);
    requireThat(unit?.status === "active" && (!side || unit.side === side), "Choose an available acting unit at this step.");
    const target = entity(frame.units,plan.targetId);
    if (plan.targetId) requireThat(target?.status === "active" && target.side !== unit.side, "Choose an opposing unit available at this step.");
    const objective = entity(frame.objectives,plan.objectiveId);
    if (plan.objectiveId) requireThat(objective, "The objective is unavailable at this step.");
    const position = plan.destination || knownPosition(unit,frame);
    if (plan.destination?.pos) {
      const [x,y] = position.pos;
      requireThat(frame.mode === "measured" && x <= frame.width && y <= frame.height,
        "Place the destination inside the supplied board dimensions.");
    }
    return {frame,plan,unit,target,objective,position};
  }
  function distance(a,b) {
    return a.pos && b.pos ? Math.hypot(a.pos[0]-b.pos[0], a.pos[1]-b.pos[1]) : null;
  }
  function distanceText(a,b) {
    const inches = distance(a,b);
    if (inches !== null) return displayInches(inches) + " between markers";
    if (a.region && b.region) return a.region === b.region ? "Same schematic region" : "Different schematic regions";
    return "Separation unknown";
  }
  function exposure(frame, unit, position) {
    if (!unit || !position.pos) return "Enemy spacing unknown";
    const opponents = frame.units.filter(other => other.side !== unit.side && other.status === "active");
    let nearest = null, minimum = Infinity, placed = 0;
    for (const opponent of opponents) {
      const inches = distance(position,knownPosition(opponent,frame));
      if (inches === null) continue;
      placed++;
      if (inches < minimum) { minimum = inches; nearest = opponent; }
    }
    if (!nearest) return "Enemy spacing unknown";
    const located = placed + " of " + opponents.length + " opposing active markers located";
    return displayInches(minimum) + " to " + nameOf(nearest,frame.units) + " · " + observedPlace(nearest,frame) + " · " + located;
  }
  function control(objective, frame) {
    if (!objective?.controlObservation || objective.owner === "unknown") return "Control unknown";
    const owner = frame.names[objective.owner] || "Neutral";
    const origins = {"source-observation":"reported", "user-observation":"your observation",
      "user-estimate":"estimate", inference:"inferred", simulation:"simulation"};
    return owner + " (" + (origins[objective.controlObservation.provenance] || "source unspecified") + ")";
  }
  function commandPoints(view, side) {
    // The stepper exposes resources only when this resolved simulation frame
    // supplies a balance. A balance delta alone cannot identify expenditure.
    if (!view.frame.simulation) return null;
    const balance = view.known?.commandPoints?.[side.toLowerCase()];
    return Number.isSafeInteger(balance) && balance >= 0 ? balance + " CP" : null;
  }
  function planName(data) {
    return verbs[data.plan.kind] + " · " + nameOf(data.unit,data.frame.units);
  }
  function project(view, input, side) {
    const data = context(view,input,side);
    const {frame,plan,unit,target,objective,position} = data;
    const start = knownPosition(unit,frame);
    const rows = [{label:"Order", value:planName(data)}, {label:"Starting marker",value:observedPlace(unit,frame)}];
    const checks = [];
    if (!unit.statusObservation) checks.push("Confirm the selected unit is available to act.");
    if (plan.kind === "move") {
      rows.push({label:"Proposed destination",value:place(position)});
      rows.push({label:"Straight-line displacement",value:distanceText(start,position)});
      checks.push("Check the path, terrain, bases, coherency and movement allowance.");
    }
    if (target) {
      rows.push({label:"Intended target",value:nameOf(target,frame.units) + " · " + observedPlace(target,frame)});
      rows.push({label:"Target marker gap",value:distanceText(position,knownPosition(target,frame))});
      checks.push("Check the chosen attack, target eligibility, range and visibility.");
    }
    if (objective) {
      rows.push({label:"Declared objective",value:nameOf(objective,frame.objectives) + " · " + observedPlace(objective,frame)});
      rows.push({label:"Objective marker gap",value:distanceText(position,knownPosition(objective,frame))});
      rows.push({label:"Control at cutoff",value:control(objective,frame)});
    }
    rows.push({label:"Closest located enemy",value:exposure(frame,unit,position)});
    const balance = commandPoints(view,unit.side);
    if (balance !== null) rows.push({label:"Acting army’s command points at cutoff",value:balance + " (simulation)"});
    if (plan.resource) rows.push({label:"Proposed resource commitment",value:plan.resource});
    if (plan.reply) rows.push({label:"Anticipated reply",value:plan.reply});
    if (plan.assumption) rows.push({label:"Your assumption",value:plan.assumption});
    if (plan.resource) checks.push("Verify the resource balance, cost and timing before spending it.");
    checks.push(view.game === "aos"
      ? "Check phase and activation priority, reactions and the battleplan’s scoring window."
      : "Check phase eligibility, opposing reactions and the mission’s scoring window.");
    checks.push("Spacing uses visible markers held at their last known positions. Verify model positions and the opponent’s reach on the table.");
    return {plan,position,rows,checks};
  }

  // Only the UI's reveal callback supplies an after view. Source and map pins
  // are resolved by the caller. Verify the adjacent events before comparing.
  function compare(before, after, input, ref, side) {
    requireThat(before?.game === after?.game && after?.frame?.system === before.game &&
      before.history?.at(-1)?.eventId === ref?.cutoffId && after.history?.at(-1)?.eventId === ref?.eventId &&
      ref?.eventId !== ref?.cutoffId && after.history.length === before.history.length+1 &&
      after.frame.stepIndex === before.frame.stepIndex+1 &&
      before.history.every((step,i) => step.eventId === after.history[i].eventId),
      "Reopen the saved decision at its original cutoff to compare it.");
    const data = context(before,input,side);
    const {unit,plan,position,target,objective,frame} = data;
    const start = knownPosition(unit,frame);
    const recorded = after.frame, action = recorded.action;
    const endUnit = entity(recorded.units,unit.id), end = knownPosition(endUnit,recorded);
    const acting = entity(recorded.units,action?.actorId);
    const actionText = after.history.at(-1).event || "Action unspecified";
    const comparison = [];
    function row(label, before, alternative, recorded) { comparison.push({label,before,alternative,recorded}); }
    row("Next order","Awaiting action",planName(data),nameOf(acting,recorded.units) + " · " + actionText);
    row("Position of " + nameOf(unit,frame.units),observedPlace(unit,frame),
      plan.kind === "move" ? place(position) + " (proposed)" : "Keep starting marker",observedPlace(endUnit,recorded));
    if (target) {
      row("Target","Awaiting selection",nameOf(target,frame.units),nameOf(entity(recorded.units,action?.targetId),recorded.units));
      row("Gap to " + nameOf(target,frame.units),distanceText(start,knownPosition(target,frame)),
        distanceText(position,knownPosition(target,frame)),distanceText(end,knownPosition(entity(recorded.units,target.id),recorded)));
    }
    if (objective) {
      const endObjective = entity(recorded.objectives,objective.id);
      row("Gap to " + nameOf(objective,frame.objectives),distanceText(start,knownPosition(objective,frame)),
        distanceText(position,knownPosition(objective,frame)),distanceText(end,knownPosition(endObjective,recorded)));
      row("Control of " + nameOf(objective,frame.objectives),control(objective,frame),"Unresolved after the proposed order",control(endObjective,recorded));
    }
    row("Closest located enemy",exposure(frame,unit,start),exposure(frame,unit,position),exposure(recorded,endUnit,end));
    const beforeBalance = commandPoints(before,unit.side), afterBalance = commandPoints(after,unit.side);
    if (beforeBalance !== null || afterBalance !== null)
      row("Acting army’s command points",beforeBalance || "Balance unknown",
        "Balance after the proposed order unresolved",afterBalance || "Balance unknown");
    if (plan.resource) row("Resource commitment","Awaiting order",plan.resource,"Expenditure unverified");
    if (plan.reply) row("Opponent reply","Awaiting action",plan.reply,"Subsequent replies outside this comparison");
    if (plan.assumption) row("Assumption","Starting observations",plan.assumption,"See the revealed action");
    return comparison;
  }
  const api = {normalizePlan,project,compare};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameBranch = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
