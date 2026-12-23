/* Read-only battlefield view for Games replay frames.
 * SVG snapshot / selected-action presentation follows the spectator pattern in
 * BMcKernan87/warhammer-vtt, reviewed at 54db28cd4bdca1f585dbf04dc04fe29e32615410:
 * src/components/AutonomousMatchSpectator.tsx and AiDuelViewer.tsx.
 * This renderer does not simulate movement, infer control or reconstruct rules.
 * Schematic slots are diagram layout only; measured mode plots supplied points.
 */
(function (root) {
  "use strict";
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const text = x => typeof x === "string" ? x : "";
  const array = x => Array.isArray(x) ? x : [];
  const finite = x => typeof x === "number" && Number.isFinite(x);
  const point = p => Array.isArray(p) && p.length === 2 && p.every(finite);
  const number = n => Number(n.toFixed(3));
  const regions = ["a-deployment", "left", "centre", "right", "b-deployment"];
  const regionLabel = {"a-deployment": "A deployment", left: "Left region", centre: "Centre region", right: "Right region", "b-deployment": "B deployment"};
  const statusLabel = {active: "Active", reserve: "In reserve", destroyed: "Destroyed", unknown: "Status unknown"};
  const locationLabel = {recorded: "Recorded location", inferred: "Inferred location", estimated: "Estimated location",
    simulated: "Simulated location", unknown: "Location unknown"};
  const sourceLabel = {"source-observation": "Source", "user-observation": "Your observation", "user-estimate": "Your estimate",
    inference: "Inferred", simulation: "Simulation"};
  const healthLabel = {modelsRemaining: "Models remaining", modelsLost: "Models lost", healthRemaining: "Health remaining", allocatedDamage: "Allocated damage"};
  const sideClass = side => side === "A" ? "is-a" : side === "B" ? "is-b" : "is-neutral";
  const coordinates = p => point(p) ? p.map(n => number(n) + "″").join(", ") : "";

  function render(input, opts = {}) {
    const f = input && typeof input === "object" ? input : {};
    const measured = f.mode === "measured" && finite(f.width) && f.width > 0 && finite(f.height) && f.height > 0 && finite(944 * f.height / f.width) && 944 * f.height / f.width > 0;
    const units = array(f.units).filter(u => u && typeof u.id === "string").map((u, i) => ({...u, badge: i + 1}));
    const objectives = array(f.objectives).filter(o => o && typeof o.id === "string").map((o, i) => ({...o, badge: "O" + (i + 1)}));
    const action = f.action && typeof f.action === "object" ? f.action : {};
    const byId = new Map(units.map(u => [u.id, u]));
    const actor = byId.get(action.actorId), target = byId.get(action.targetId);
    const focused = byId.get(opts.focus) || actor || null;
    const names = {A: text(f.names?.A) || "Army A", B: text(f.names?.B) || "Army B"};
    const inside = p => point(p) && p[0] >= 0 && p[1] >= 0 && p[0] <= f.width && p[1] <= f.height;
    const knownRegion = x => regions.includes(x);
    const lastKnown = u => Number.isInteger(u.observedAt) && Number.isInteger(f.stepIndex) && u.observedAt < f.stepIndex && u.locationKind !== "unknown";
    const isPlaced = u => u.status !== "reserve" && u.status !== "destroyed" && (measured ? inside(u.pos) : knownRegion(u.region));
    const placed = units.filter(isPlaced);
    const unknown = units.filter(u => !isPlaced(u) && u.status !== "reserve" && u.status !== "destroyed");
    const reserves = units.filter(u => u.status === "reserve"), destroyed = units.filter(u => u.status === "destroyed");
    const objectivePlaced = o => measured ? inside(o.pos) : knownRegion(o.region);
    const unitPosition = new Map(), objectivePosition = new Map();
    let board = "", boardHeight = 700;
    const sx = 28, sy = 28, sw = 944;
    let project = null, boardBounds = null;

    if (measured) {
      const sh = sw * f.height / f.width;
      boardHeight = sh + 70;
      boardBounds = {left: sx + 6, right: sx + sw - 6, top: sy + 6, bottom: sy + sh - 6};
      project = p => [sx + p[0] / f.width * sw, sy + p[1] / f.height * sh];
      board += `<rect class="pip-gmap-board" x="${sx}" y="${sy}" width="${sw}" height="${number(sh)}" rx="5"/>`;
      for (const z of array(f.zones)) {
        if (!z || !["A", "B"].includes(z.side) || !Array.isArray(z.points) || z.points.length < 3 || !z.points.every(inside)) continue;
        const points = z.points.map(p => project(p).map(number).join(",")).join(" ");
        board += `<polygon class="pip-gmap-zone ${sideClass(z.side)}" points="${points}"><title>${esc(names[z.side])} · recorded deployment zone</title></polygon>`;
      }
      for (const t of array(f.terrain)) {
        if (!t || ![t.x, t.y, t.w, t.h].every(finite) || t.w <= 0 || t.h <= 0 || !inside([t.x, t.y]) || !inside([t.x + t.w, t.y + t.h])) continue;
        const [x, y] = project([t.x, t.y]);
        board += `<rect class="pip-gmap-terrain" x="${number(x)}" y="${number(y)}" width="${number(t.w / f.width * sw)}" height="${number(t.h / f.height * sh)}"><title>${esc(t.name || "Recorded terrain footprint")}</title></rect>`;
      }
      board += `<text class="pip-gmap-scale" x="500" y="${number(sh + 57)}" text-anchor="middle">${number(f.width)}″ × ${number(f.height)}″ · supplied board dimensions</text>`;
      placed.forEach(u => unitPosition.set(u.id, project(u.pos)));
      objectives.filter(objectivePlaced).forEach(o => objectivePosition.set(o.id, project(o.pos)));
    } else {
      const entries = region => [
        ...objectives.filter(o => o.region === region).map(o => ({kind: "objective", item: o})),
        ...placed.filter(u => u.region === region).map(u => ({kind: "unit", item: u}))
      ];
      const count = region => entries(region).length;
      const height = (n, cols, min) => Math.max(min, 70 + Math.ceil(n / cols) * 90);
      const aHeight = height(count("a-deployment"), 10, 140);
      const middleHeight = height(Math.max(count("left"), count("centre"), count("right")), 3, 230);
      const bHeight = height(count("b-deployment"), 10, 140);
      const middleY = sy + aHeight + 18, bY = middleY + middleHeight + 18;
      const boxes = {
        "a-deployment": [sx, sy, sw, aHeight, 10],
        left: [sx, middleY, 302, middleHeight, 3],
        centre: [349, middleY, 302, middleHeight, 3],
        right: [670, middleY, 302, middleHeight, 3],
        "b-deployment": [sx, bY, sw, bHeight, 10]
      };
      boardHeight = bY + bHeight + 28;
      for (const region of regions) {
        const [x, y, w, h, cols] = boxes[region], side = region === "a-deployment" ? "A" : region === "b-deployment" ? "B" : null;
        board += `<rect class="pip-gmap-region ${sideClass(side)}" x="${x}" y="${y}" width="${w}" height="${h}" rx="10"/>`;
        board += `<text class="pip-gmap-region-name" x="${x + 18}" y="${y + 30}">${esc(regionLabel[region])}</text>`;
        const items = entries(region);
        if (!items.length) board += `<text class="pip-gmap-empty-region" x="${x + w / 2}" y="${y + h / 2 + 12}" text-anchor="middle">No location recorded here</text>`;
        items.forEach(({kind, item}, i) => {
          const p = [x + 24 + (i % cols + .5) * (w - 48) / cols, y + 74 + Math.floor(i / cols) * 90];
          (kind === "unit" ? unitPosition : objectivePosition).set(item.id, p);
        });
      }
    }

    // Label layout is separate from recorded positions. Keep crowded positions
    // as small pins, and offset their numbered buttons with connecting lines.
    // Movement/attack overlays continue to use unitPosition, never label slots.
    const labelPosition = new Map(unitPosition), offsetLabels = new Set();
    if (measured) {
      const anchors = placed.map(u => ({id: u.id, p: unitPosition.get(u.id)}));
      const objectivePoints = [...objectivePosition.values()];
      const apart = (a, b, gap) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 >= gap ** 2;
      const within = p => p[0] >= boardBounds.left + 39 && p[0] <= boardBounds.right - 39 && p[1] >= boardBounds.top + 39 && p[1] <= boardBounds.bottom - 39;
      const crowded = anchors.filter(a => !within(a.p) || anchors.some(b => a.id !== b.id && !apart(a.p, b.p, 88)) || objectivePoints.some(p => !apart(a.p, p, 88)));
      const crowdedIds = new Set(crowded.map(a => a.id));
      const occupied = [...anchors.filter(a => !crowdedIds.has(a.id)).map(a => a.p), ...objectivePoints];
      let shelf = 0;
      for (const a of crowded) {
        let chosen = null;
        const maxRadius = Math.hypot(sw, boardBounds.bottom - boardBounds.top);
        for (let radius = 62; radius < maxRadius && !chosen; radius += 32) {
          for (let n = 0; n < 24; n++) {
            const angle = -Math.PI / 2 + n * Math.PI / 12;
            const candidate = [a.p[0] + Math.cos(angle) * radius, a.p[1] + Math.sin(angle) * radius];
            if (within(candidate) && occupied.every(p => apart(candidate, p, 88)) && anchors.every(b => apart(candidate, b.p, 44))) {
              chosen = candidate;
              break;
            }
          }
        }
        if (!chosen) {
          // Very dense/narrow boards get an annotation shelf outside the board.
          // These remain labelled pins, not substitute battlefield positions.
          chosen = [62 + (shelf % 10) * 96, boardHeight + 52 + Math.floor(shelf / 10) * 90];
          shelf++;
        }
        labelPosition.set(a.id, chosen);
        offsetLabels.add(a.id);
        occupied.push(chosen);
      }
      if (shelf) {
        board += `<text class="pip-gmap-scale" x="28" y="${number(boardHeight + 10)}">Crowded-position labels</text>`;
        boardHeight += 100 + Math.floor((shelf - 1) / 10) * 90;
      }
    }

    function location(u) {
      if (u.status === "reserve") return "In reserve; no battlefield position shown";
      if (u.status === "destroyed") return "Destroyed; no active battlefield position shown";
      if (measured && inside(u.pos)) return (locationLabel[u.locationKind] || "Recorded location") + " · " + coordinates(u.pos);
      if (!measured && knownRegion(u.region)) return (locationLabel[u.locationKind] || "Recorded region") + " · " + regionLabel[u.region];
      if (measured && knownRegion(u.region)) return "Point unknown · " + (locationLabel[u.locationKind] || "Reported region") + " · " + regionLabel[u.region];
      return "Position unknown";
    }
    function flags(u) {
      return [focused?.id === u.id ? "is-focus" : "", actor?.id === u.id ? "is-actor" : "", target?.id === u.id ? "is-target" : "", u.locationKind === "inferred" ? "is-inferred" : "", lastKnown(u) ? "is-last-known" : ""].filter(Boolean).join(" ");
    }
    function aria(u) {
      return `${u.badge}. ${u.name || "Unnamed unit"}, ${names[u.side] || "Side unknown"}. ${location(u)}. ${lastKnown(u) ? "Last observed at step " + (u.observedAt + 1) + ". " : ""}Select unit details.`;
    }
    function unitButton(u, compact = false) {
      return `<button type="button" class="pip-gmap-unit ${sideClass(u.side)} ${flags(u)}${compact ? " is-compact" : ""}" data-game-map-unit="${esc(u.id)}" aria-pressed="${focused?.id === u.id}" aria-label="${esc(aria(u))}"><span class="pip-gmap-badge" aria-hidden="true">${u.badge}</span><span class="pip-gmap-unit-copy"><strong>${esc(u.name || "Unnamed unit")}</strong><small>${esc(names[u.side] || "Side unknown")}${actor?.id === u.id ? " · Acting" : ""}${target?.id === u.id ? " · Target" : ""}${lastKnown(u) ? " · Last known" : ""}${u.locationKind === "inferred" ? " · Inferred" : u.locationKind === "estimated" ? " · Estimate" : ""}</small></span></button>`;
    }
    function line(points, className, label) {
      if (points.length < 2 || points.some(p => !point(p))) return "";
      const end = points.at(-1), prev = points.at(-2), d = Math.hypot(end[0] - prev[0], end[1] - prev[1]);
      if (d < .01) return "";
      const ux = (end[0] - prev[0]) / d, uy = (end[1] - prev[1]) / d;
      const arrow = [end, [end[0] - ux * 18 - uy * 8, end[1] - uy * 18 + ux * 8], [end[0] - ux * 18 + uy * 8, end[1] - uy * 18 - ux * 8]];
      return `<g class="pip-gmap-link ${className}"><title>${esc(label)}</title><polyline points="${points.map(p => p.map(number).join(",")).join(" ")}"/><polygon points="${arrow.map(p => p.map(number).join(",")).join(" ")}"/></g>`;
    }

    let overlay = "", overlayNote = "";
    if (measured && action.kind === "move") {
      const path = array(action.path);
      if (path.length > 1 && path.every(inside)) {
        overlay = line(path.map(project), "is-route", "Recorded movement path for this step");
        if (overlay) overlayNote = "Solid arrow: supplied movement path.";
      } else if (inside(action.from) && inside(action.to)) {
        const scope = action.estimated ? "includes an estimated endpoint" : f.simulation ? "simulation endpoints only" : "recorded endpoints only";
        overlay = line([project(action.from), project(action.to)], "is-endpoints", scope + " · route unknown");
        if (overlay) overlayNote = "Dashed arrow: " + scope + "; route unknown.";
      }
    } else {
      const from = unitPosition.get(action.actorId), to = unitPosition.get(action.targetId) || objectivePosition.get(action.objectiveId);
      if (from && to) {
        overlay = line([from, to], "is-relation", "Current action relationship; no range or line of sight claim");
        if (overlay) overlayNote = measured ? "Dotted arrow: action relationship; range and line of sight are not checked." : "Dotted arrow: action relationship between diagram slots.";
      }
    }

    // One squad's revealed sightings joined in time order (#123). A move without a known end, or time off the board,
    // breaks the line. It is never the route that was walked.
    const trail = array(focused?.trail), traced = !!opts.trace && measured && trail.length > 0;
    let trailPath = "";
    if (traced) {
      let run = [];
      const flush = () => { if (run.length > 1) trailPath += `<polyline points="${run.map(p => p.map(number).join(",")).join(" ")}"/>`; run = []; };
      for (const t of trail) {
        const p = !t.gap && inside(t.observation?.value) ? project(t.observation.value) : null;
        if (!p) { flush(); continue; }
        run.push(p);
        trailPath += `<circle cx="${number(p[0])}" cy="${number(p[1])}" r="9"><title>Step ${t.at + 1} · ${esc(coordinates(t.observation.value))}</title></circle>`;
      }
      flush();
      trailPath = `<g class="pip-gmap-trail ${sideClass(focused.side)}" data-game-map-trail="${esc(focused.id)}">${trailPath}</g>`;
    }

    let leaders = "", tokens = "";
    for (const u of placed.filter(u => offsetLabels.has(u.id))) {
      const p = unitPosition.get(u.id), label = labelPosition.get(u.id);
      leaders += `<g class="pip-gmap-pin ${sideClass(u.side)}" data-game-map-pin="${esc(u.id)}" data-game-map-position="${esc(u.pos.join(","))}"><title>${esc(u.name || "Unnamed unit")} · ${esc(location(u))} · numbered badge offset for readability</title><line x1="${number(p[0])}" y1="${number(p[1])}" x2="${number(label[0])}" y2="${number(label[1])}"/><circle cx="${number(p[0])}" cy="${number(p[1])}" r="4"/></g>`;
    }
    for (const o of objectives) {
      const p = objectivePosition.get(o.id);
      if (!p) continue;
      tokens += `<g class="pip-gmap-objective ${sideClass(o.owner)}${o.owner === "unknown" ? " is-unknown" : ""}" ${opts.jump ? `data-game-map-objective="${esc(o.id)}" role="button" tabindex="0" aria-label="${esc(o.badge + ". " + (o.name || "Objective") + ". " + controlLabel(o) + ". Show its history.")}" ` : ""}transform="translate(${p.map(number).join(" ")})"><title>${esc(o.name || o.badge)} · ${o.template ? "Template marker · " : ""}${esc(controlLabel(o))}</title><rect x="-30" y="-30" width="60" height="60" rx="6"/><text text-anchor="middle" y="10">${esc(o.badge)}</text></g>`;
    }
    for (const u of placed) {
      const p = labelPosition.get(u.id);
      tokens += `<g class="pip-gmap-token ${sideClass(u.side)} ${flags(u)}" transform="translate(${p.map(number).join(" ")})" role="button" tabindex="0" data-game-map-unit="${esc(u.id)}" aria-pressed="${focused?.id === u.id}" aria-label="${esc(aria(u))}"><title>${esc(u.name || "Unnamed unit")} · ${esc(location(u))}</title><circle class="pip-gmap-focus-ring" r="39"/><circle class="pip-gmap-token-dot" r="32"/><text text-anchor="middle" y="10" aria-hidden="true">${u.badge}</text></g>`;
    }

    const ref = (u, fallback) => u ? `<button type="button" class="pip-gmap-ref ${sideClass(u.side)}" data-game-map-unit="${esc(u.id)}">${u.badge} · ${esc(u.name || "Unnamed unit")}</button>` : `<span>${esc(fallback)}</span>`;
    const objective = objectives.find(o => o.id === action.objectiveId);
    const actorName = actor?.name || text(action.unit);
    const targetName = target?.name || text(action.target) || objective?.name || text(action.objective);
    const verb = action.kind === "move" ? "Move" : action.kind === "attack" ? "Attack" : "Action";
    const actionHTML = actorName || targetName ? `<span class="pip-gmap-action-kind">${verb}</span>${ref(actor, actorName || "Unit not stated")}${targetName ? `<span class="pip-gmap-relation-word">${action.kind === "move" ? "· related to" : "→"}</span>${ref(target, targetName)}` : ""}` : `<span>No unit action is recorded at this step.</span>`;
    function citation(label, o) {
      if (!o) return "";
      const when = Number.isInteger(o.occurredAt) ? "step " + (o.occurredAt + 1) : "exact step unknown";
      const available = Number.isInteger(o.availableAt) && o.availableAt !== o.occurredAt ? " · disclosed at step " + (o.availableAt + 1) : "";
      const ref = text(o.sourceRef);
      const frame = /^(Still|Video [\d.]+s) · SHA-256 ([a-f0-9]{64})$/.exec(ref);
      const source = frame ? " · " + frame[1] + " · " + frame[2].slice(0,12) :
        ref && ref.toLowerCase() !== when && ref !== "Deployment" ? " · " + esc(ref) : "";
      const proof = frame ? text(o.evidence).replace(/^Reviewed visual match to ([a-f0-9]{12})[a-f0-9]{52}/,"Reviewed visual match to $1") : o.evidence;
      return `<small class="pip-gmap-evidence"><b>${esc(label)}</b> · ${esc(sourceLabel[o.provenance] || "Source")} · ${when}${available}${source}<br>${esc(proof)}</small>`;
    }
    function unitEvidence(u) {
      const last = u.observedAt == null && (u.positionObservation?.value ? u.positionObservation : u.lastPositionObservation);
      const parts = [];
      if (last) {
        const value = point(last.value) ? coordinates(last.value) : regionLabel[last.value];
        parts.push(citation("Last seen · " + value + " · previous location only", last));
      }
      if (u.positionObservation && u.positionObservation !== last) parts.push(citation("Location", u.positionObservation));
      if (!u.positionObservation && !u.statusObservation) parts.push(`<small class="pip-gmap-evidence">${esc(u.evidence || "No location evidence supplied.")}</small>`);
      if (u.statusObservation) parts.push(citation("Status", u.statusObservation));
      if (u.healthObservation) {
        const values = Object.entries(u.healthObservation.value).map(([k, n]) => healthLabel[k] + " " + n).join(" · ");
        parts.push(citation(values, u.healthObservation));
      }
      return parts.map(part => `<p>${part}</p>`).join("");
    }
    function controlLabel(o) {
      if (o.owner === "unknown" || !["A","B","neutral"].includes(o.owner)) return "Control unknown";
      const estimated = o.controlObservation?.provenance === "user-estimate";
      if (o.owner === "neutral") return estimated ? "Estimated neutral" : "Recorded neutral";
      return (estimated ? "Estimated control for " : "Control recorded for ") + names[o.owner];
    }
    function objectiveEvidence(o) {
      const pos = o.positionObservation, control = o.controlObservation;
      if (!pos && !control) return o.evidence ? `<small>${esc(o.evidence)}</small>` : "";
      const location = point(o.pos) ? coordinates(o.pos) : knownRegion(o.region) ? regionLabel[o.region] : "Unknown";
      return citation((o.template && pos?.provenance === "inference" ? "Template assumption" : "Location") + " · " + location, pos) + citation("Control", control);
    }
    const jump = (at, label) => opts.jump ? `<button type="button" class="lnk" data-step-go="${at}">${label}</button>` : label;
    const late = o => o && Number.isInteger(o.availableAt) && o.availableAt !== o.occurredAt ? " · disclosed at step " + (o.availableAt + 1) : "";
    // A link to the moment in the source, or the source reference in words.
    const cite = (at, o) => opts.link?.(at, o) || (text(o?.sourceRef) ? esc(text(o.sourceRef).replace(/ · SHA-256 .*/, "")) : "");
    const lost = {moved: "Moved, end position not known", unknown: "Location marked unknown", reserve: "In reserve", destroyed: "Destroyed"};
    function trailHTML(u) {
      const rows = array(u.trail);
      if (!rows.length) return "";
      const seen = rows.filter(t => !t.gap).length;
      return `<details class="pip-gmap-history" data-game-map-stops="${esc(u.id)}" ${opts.trace ? "open" : ""}><summary>Where this squad was seen · ${seen}</summary>
        ${measured && opts.jump ? `<label class="pip-out"><input type="checkbox" data-game-map-trace ${opts.trace ? "checked" : ""}> Draw the trail on the map</label>` : ""}
        <ol>${rows.map(t => t.gap ? `<li class="is-gap" data-trail-gap>${jump(t.at, "Step " + (t.at + 1))} · ${lost[t.gap] || "Status unknown"}</li>` :
          `<li data-trail-stop>${jump(t.at, "Step " + (t.at + 1))} · ${point(t.observation.value) ? coordinates(t.observation.value) : esc(regionLabel[t.observation.value])}${late(t.observation)}${cite(t.at, t.observation) ? " · " + cite(t.at, t.observation) : ""}</li>`).join("")}</ol>
        <p class="src">Sightings in the order they happened, up to this step. The path between two of them is not known.</p></details>`;
    }
    // Who the record says held a marker, and when (#124). Control only: no points are worked out from it.
    function objectiveHistory(o) {
      const rows = array(o.control);
      if (!rows.length) return "";
      const holder = {A: names.A, B: names.B, neutral: "Neutral", unknown: "Unknown"};
      return `<details class="pip-gmap-history" data-game-map-history="${esc(o.id)}" ${opts.objective === o.id ? "open" : ""}><summary>History · ${rows.length} observation${rows.length === 1 ? "" : "s"}</summary>
        <ol>${rows.map(t => `<li data-control="${esc(t.owner)}">${jump(t.at, "Step " + (t.at + 1))} · <b>${esc(holder[t.owner] || "Unknown")}</b> · ${esc(sourceLabel[t.observation.provenance] || "Source")}${late(t.observation)}${cite(t.at, t.observation) ? " · " + cite(t.at, t.observation) : ""}<br>${esc(t.observation.evidence)}</li>`).join("")}</ol>
        <p class="src">What the record says up to this step. No points are worked out from it.</p></details>`;
    }
    const detail = focused ? `<div class="pip-gmap-detail"><h5>Unit details</h5>
      <p><b>${focused.badge} · ${esc(focused.name || "Unnamed unit")}</b><br>${esc(names[focused.side] || "Side unknown")} · ${esc(statusLabel[focused.status] || "Status unknown")}</p>
      <p>${esc(location(focused))}</p>
      ${lastKnown(focused) ? `<p class="pip-gmap-observation">Last observed at step ${focused.observedAt + 1} · ${f.stepIndex - focused.observedAt} step${f.stepIndex - focused.observedAt === 1 ? "" : "s"} ago.</p>` : ""}
      ${unitEvidence(focused)}${focused.note ? `<p>${esc(focused.note)}</p>` : ""}${trailHTML(focused)}</div>` :
      `<div class="pip-gmap-detail"><h5>Unit details</h5><p>Select a numbered unit on the map or in the lists to inspect its location and evidence.</p></div>`;
    const tray = (title, group, className) => group.length ? `<section class="pip-gmap-tray ${className}"><h5>${title} <span>${group.length}</span></h5><div class="pip-gmap-tray-list">${group.map(u => unitButton(u, true)).join("")}</div></section>` : "";
    const system = f.system === "aos" ? "Age of Sigmar" : f.system === "40k" ? "Warhammer 40,000" : "Game system unstated";
    const stage = Number.isInteger(f.round) && f.round > 0 ? "Round " + f.round : "Deployment";
    const context = [stage, text(f.phase).toLowerCase() === stage.toLowerCase() ? "" : text(f.phase), system, f.simulation ? "Simulation" : ""].filter(Boolean).join(" · ");
    const caption = measured ? "Only supplied coordinates are plotted. Numbered badges identify units; their size does not represent model bases. Terrain shows recorded footprints only." + (offsetLabels.size ? " Small pins mark crowded positions; their numbered badges are offset for readability." : "") : "Schematic diagram, not to scale. Token slots are not tabletop coordinates. Left and right follow the source’s viewpoint; deployment rows do not establish table orientation.";
    const notes = array(f.warnings).filter(w => typeof w === "string" && w);
    return `<section class="pip-game-map" aria-label="Battlefield at the current game step"><div class="pip-gmap-heading"><div><h4>Battlefield at this step</h4><p>${esc(context)}</p></div><span class="pip-gmap-mode">${measured ? "Board coordinates" : "Schematic regions"}</span></div><div class="pip-gmap-action" aria-label="Current action">${actionHTML}</div><div class="pip-gmap-layout"><figure class="pip-gmap-figure"><svg class="pip-gmap-svg" viewBox="0 0 1000 ${number(boardHeight)}" role="group" aria-label="${measured ? "Recorded battlefield coordinates" : "Schematic battlefield regions"}; select a numbered unit for details" preserveAspectRatio="xMidYMid meet">${board}${trailPath}${overlay}${leaders}${tokens}</svg><figcaption>${caption}${overlayNote ? " " + overlayNote : ""}</figcaption><div class="pip-gmap-legend"><span class="is-a">A · ${esc(names.A)}</span><span class="is-b">B · ${esc(names.B)}</span><span>Outlined: current actor / target</span></div></figure><div class="pip-gmap-sidebar">${detail}<div class="pip-gmap-roster"><h5>Units on the map <span>${placed.length}</span></h5>${placed.length ? placed.map(u => unitButton(u)).join("") : `<p>No unit locations are available for this view yet.</p>`}</div></div></div>${tray("Position unknown", unknown, "is-unknown-tray")}${tray("In reserve", reserves, "is-reserve-tray")}${tray("Destroyed", destroyed, "is-destroyed-tray")}${objectives.length ? `<section class="pip-gmap-objectives"><h5>Objectives</h5><ul>${objectives.map(o => `<li><b>${esc(o.badge)} · ${esc(o.name || "Objective")}</b> · ${esc(controlLabel(o))}${!objectivePlaced(o) ? " · Position unknown" : ""}${objectiveEvidence(o)}${objectiveHistory(o)}</li>`).join("")}</ul></section>` : ""}${notes.length ? `<details class="pip-gmap-notes"><summary>Map evidence and limits (${notes.length})</summary><ul>${notes.map(w => `<li>${esc(w)}</li>`).join("")}</ul></details>` : ""}</section>`;
  }

  const api = {render};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameMapView = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
