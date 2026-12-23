/* Optional VTT close-up. Only the inspected source snapshot enters this view.
 * Guesses live for one mount and one objective, route pair or formation. */
(function (root) {
  "use strict";
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const inches = n => +n.toFixed(2) + "″";
  const point = p => p.map(inches).join(", ");
  const distance = n => root.WHGameModels.roundInches(n).toFixed(2) + "″";
  const footprint = ({shape,widthMm,heightMm}) =>
    esc(shape) + " · " + esc(widthMm) + (widthMm === heightMm ? "" : " × " + esc(heightMm)) + " mm";
  const gapLabel = (row, radius) => {
    // A rounded 3.00″ can fall on either side of the practice boundary.
    if (inches(row.gap) === inches(radius) && Math.abs(row.gap - radius) > 1e-6) {
      if (!row.inRange) return "&gt;" + inches(radius);
      if (row.gap < radius) return "&lt;" + inches(radius);
    }
    return inches(row.gap);
  };
  function nearestMarker(living, objectives) {
    let nearest, distance = Infinity;
    for (const objective of objectives) {
      for (const {pos} of living) {
        const gap = Math.hypot(pos[0] - objective.pos[0], pos[1] - objective.pos[1]);
        if (gap < distance) { nearest = objective; distance = gap; }
      }
    }
    return nearest;
  }

  // Fit the selected subject in inches. A fixed viewBox keeps both axes at the
  // same scale, even when the replay moves into a narrow phone layout.
  function diagram(living, selected, objective, lesson, view, revealed, number, pair, formation) {
    const tracks = pair ? [pair.first,pair.second] : view === "route" ? [selected] : [];
    const marker = view === "objective" ? objective : null;
    const extents = living.map(m => [m.pos, m.base.widthMm / 50.8, m.base.heightMm / 50.8]);
    // Reserve the full practice circle up front. Revealing it should neither
    // move the models across the screen nor clip the boundary at the edge.
    if (marker) {
      const radius = lesson.markerRadius + lesson.radius;
      extents.push([marker.pos,radius,radius]);
    }
    for (const track of tracks) for (const pos of track.path) extents.push([pos,0,0]);
    const bounds = axis => [
      Math.min(...extents.map(e => e[0][axis] - e[1+axis])) - 1,
      Math.max(...extents.map(e => e[0][axis] + e[1+axis])) + 1
    ];
    const [left,right] = bounds(0), [top,bottom] = bounds(1);
    const scale = Math.min(600 / (right-left), 360 / (bottom-top), formation ? 90 : 60);
    const x = n => 300 + scale * (n - (left + right) / 2);
    const y = n => 180 + scale * (n - (top + bottom) / 2);
    const coords = ([a,b]) => 'cx="' + x(a) + '" cy="' + y(b) + '"';
    // Anchor the grid to the source board. Leave the margin outside it blank.
    let grid = "";
    for (let i=0;i<=60;i++) grid += 'M' + x(i) + ' ' + y(0) + 'v' + 44*scale;
    for (let i=0;i<=44;i++) grid += 'M' + x(0) + ' ' + y(i) + 'h' + 60*scale;
    let svg = '<path class="model-grid" d="' + grid + '"/>';
    if (marker) {
      const centre = coords(marker.pos);
      if (revealed) svg += '<circle class="model-range" ' + centre + ' r="' + (lesson.markerRadius + lesson.radius) * scale + '"/>';
      svg += '<circle class="model-marker" ' + centre + ' r="' + lesson.markerRadius * scale + '"/>' +
        '<circle class="model-marker-centre" ' + centre + ' r="3"/>';
    }
    for (const [index,{path}] of tracks.entries()) {
      const points = path.map(p => [x(p[0]),y(p[1])].join(","));
      const style = pair && !index ? " model-primary" : "";
      svg += '<polyline class="model-route' + style + '" points="' + points.join(" ") + '"/>' +
        '<circle class="model-origin' + style + '" ' + coords(path[0]) + ' r="6"/>';
      for (const pos of path.slice(1,-1))
        svg += '<circle class="model-waypoint' + style + '" ' + coords(pos) + ' r="4"/>';
      if (pair && revealed && tracks[index].extra > 1e-6)
        svg += '<polyline class="model-direct" points="' + points[0] + ' ' + points.at(-1) + '"/>';
    }
    // Keep the original scale and positions throughout a trial loss. Lines
    // run behind the bases. A diamond marks their actual point of contact.
    let marks = "";
    const short = new Set();
    if (formation?.revealed) {
      const {pairs,rows,required} = formation.check;
      const placements = new Map(living.map(m => [m.id,m]));
      for (const row of rows) if (row.neighbors.length < required) short.add(row.id);
      for (const {a,b,linked,touching} of pairs) {
        if (!linked) continue;
        const first = placements.get(a), second = placements.get(b);
        const [ax,ay] = first.pos, [bx,by] = second.pos;
        svg += '<path class="formation-link" d="M' + x(ax) + ' ' + y(ay) + 'L' + x(bx) + ' ' + y(by) + '"/>';
        if (touching) {
          const share = first.base.widthMm / (first.base.widthMm + second.base.widthMm);
          const size = Math.min(8,scale * Math.min(first.base.widthMm,second.base.widthMm) / 127);
          marks += '<path class="formation-contact" transform="translate(' + x(ax+(bx-ax)*share) + ' ' +
            y(ay+(by-ay)*share) + ') scale(' + size + ')" d="M0 -1L1 0 0 1 -1 0Z"/>';
        }
      }
    }
    // Draw the selected base last. The numbered buttons duplicate every SVG
    // target for keyboard access and for small or overlapping footprints.
    for (const m of [...living.filter(m => m !== selected), selected]) {
      const rx = m.base.widthMm / 50.8 * scale, ry = m.base.heightMm / 50.8 * scale;
      const r = Math.min(rx,ry);
      const style = formation ? (m.id === formation.omitted ? 'formation-omitted' : '') :
        m === selected ? 'model-selected' : !pair ? '' : pair.second.id === m.id ? 'model-secondary' : 'model-muted';
      if (short.has(m.id))
        svg += '<circle class="formation-short" ' + coords(m.pos) + ' r="' + (r+Math.min(5,r/3)) + '"/>';
      svg += '<g data-model-pin="' + esc(m.id) + '" class="' + style + '">' +
        '<ellipse ' + coords(m.pos) + ' rx="' + rx + '" ry="' + ry + '"/>' +
        (r >= 10 ? '<text x="' + x(m.pos[0]) + '" y="' + y(m.pos[1]) + '" font-size="' + Math.min(24,1.22*r) +
          '">' + number(m.id) + '</text>' : '') + '</g>';
    }
    return '<svg data-model-board aria-hidden="true" viewBox="0 0 600 360">' + svg + marks + '</svg>';
  }

  function routeResult(pair, guess, number, game) {
    const {first,second,winner,difference} = pair;
    const verdict = winner === "tie" ? "Same distance to 0.01″." :
      "Model " + number(pair[winner].id) + " travelled " + distance(difference) + " farther.";
    const rows = [first, second];
    const other = winner === "first" ? second : first;
    const reversed = winner !== "tie" &&
      root.WHGameModels.roundInches(other.direct) > root.WHGameModels.roundInches(pair[winner].direct);
    const breakdown = rows.filter(r => r.segments.length > 1).map(row =>
      '<p>Model ' + number(row.id) + ' · ' + row.segments.map(distance).join(" + ") + '</p>').join("");
    const cue = game === "40k" ? "Before moving a scorer, trace each model’s path and check which bases can still contribute OC." :
      "Before committing the unit, trace each model’s path and check who can contribute Control at the battleplan’s scoring step.";
    return '<p data-route-winner="' + winner + '"><strong>' + (winner === guess ? "Correct. " : "Check the paths. ") +
      verdict + '</strong></p><table><thead><tr><th>Model</th><th>Route</th><th>Straight</th><th>Extra</th></tr></thead><tbody>' +
      rows.map(row => '<tr><th scope="row">' + number(row.id) + '</th><td>' + distance(row.length) + '</td><td>' +
        distance(row.direct) + '</td><td>' + distance(row.extra) + '</td></tr>').join("") + '</tbody></table>' +
      (reversed ? '<p>Model ' + number(other.id) + ' ended farther from its start. The bends in model ' +
        number(pair[winner].id) + '’s path made its route longer.</p>' : '') +
      '<p>Extra is the distance beyond a straight line between the endpoints. ' +
      (rows.some(row => row.extra > 1e-6) ? 'The dotted line measures that gap. A shortcut may be illegal.' :
        'Both routes match their straight distances to 0.01″.') + '</p>' +
      (breakdown ? '<details><summary>Show each segment</summary>' + breakdown +
        '<p>Lengths are rounded for display after adding the original segments.</p></details>' : '') +
      '<p><strong>At the table</strong> · ' + cue + '</p>';
  }

  function mount(host, snapshot, opts = {}) {
    host.replaceChildren();
    if (!snapshot) return null;
    const {models, objectives, game, unitName, side, reason} = snapshot;
    const living = (models || []).filter(m => m.hp > 0);
    const number = id => models.findIndex(m => m.id === id) + 1;
    // Following the replay keeps explicit choices only. A default close-up
    // can follow a new nearest objective after the formation moves.
    let selected = living.find(m => m.id === opts.modelId);
    let objective = objectives?.find(o => o.id === opts.objectiveId);
    let chosenModelId = selected?.id, chosenObjectiveId = objective?.id;
    selected ||= living[0];
    objective ||= nearestMarker(living, objectives || []);
    let lesson, view, revealed = false;
    const panel = host.ownerDocument.createElement("details");
    panel.className = "pip-models" + (side === "B" ? " model-side-b" : "");
    panel.setAttribute("data-model-inspector", "");
    panel.open = !!opts.open;
    panel.innerHTML = '<summary>Inspect models' + (unitName ? ' <span>· ' + esc(unitName) + '</span>' : '') + '</summary>';
    host.append(panel);
    const controls = {
      get open() { return panel.open; },
      get modelId() { return selected?.id; },
      get objectiveId() { return objective?.id; },
      get chosenModelId() { return chosenModelId; },
      get chosenObjectiveId() { return chosenObjectiveId; }
    };
    if (reason || !selected) {
      panel.insertAdjacentHTML("beforeend", '<p>' + esc(reason || "No surviving models at this step.") + '</p>');
      return controls;
    }
    const query = selector => panel.querySelector(selector);
    const routes = root.WHGameModels?.routes(snapshot) || [];
    const routeFor = m => routes.find(r => r.id === m.id);
    let pair, formation, checked = false;
    const canCheck = living.length >= 2 && root.WHGameModels?.formation && root.WHGameFormationView;
    if (routes.length >= 2) controls.compareRoutes = () => { if (!pair) compare(selected.id); };
    function loadLesson() {
      revealed = false;
      lesson = objective && root.WHGameModels?.lesson(snapshot, objective.id);
      view = lesson ? "objective" : "formation";
    }
    loadLesson();
    // Each trial owns its inputs and drawing. Resolve the opposing placements
    // only on demand at the captured step, never from the archive or roster.
    const trials = new Map();
    const addTrial = (id,label,render) => trials.set(id, {label,
      render: (map, drill) => root.WHReplayAssets?.supports(id)
        ? root.WHReplayAssets.trial(id, drill, () => render(map, drill)) : render(map, drill)
    });
    const terrain = (opts.terrain || []).filter(t => t?.kind !== "decorative");
    if (opts.screen && root.WHGameMoveView) {
      let preset;
      addTrial("move", "Plan a move", (map,drill) => {
        root.WHGameMoveView.mount(map,drill,opts.screen(),terrain,objective?.id,opts.movement,preset,opts.observed);
        preset = null;
      });
      controls.retryMove = plan => {
        preset = plan.trial;
        panel.open = true;
        view = "move";
        draw();
        return !!query("[data-move-commit]");
      };
    }
    if (opts.screen && root.WHGameSequenceView) {
      let preset;
      addTrial("sequence","Two units",(map,drill) => {
        root.WHGameSequenceView.mount(map,drill,opts.screen(),terrain,objective?.id,opts.phase,opts.movement,preset);
        preset = null;
      });
      controls.retrySequence = plan => {
        preset = plan;
        panel.open = true;
        view = "sequence";
        draw();
        return !!query("[data-sequence-reveal]");
      };
    }
    if (opts.screen && (root.WHGameScreenView || root.WHReplayAssets?.supports("screen")))
      addTrial("screen", "Enemy screen", (map,drill) => root.WHGameScreenView.mount(map,drill,opts.screen(),selected.id));
    if (opts.screen && root.WHGameDetourView) {
      let retry;
      addTrial("detour", "Detour", (map,drill) => {
        root.WHGameDetourView.mount(map,drill,opts.screen(),snapshot,terrain,opts.saveDetour,retry);
        retry = null;
      });
      controls.retryDetour = card => {
        retry = card;
        panel.open = true;
        view = "detour";
        draw();
        return !!query("[data-detour-reveal]");
      };
    }
    if (objective && (root.WHGameReachView || root.WHReplayAssets?.supports("reach")))
      addTrial("reach", "Objective reach", (map,drill) => root.WHGameReachView.mount(map,drill,snapshot,objective.id,terrain));
    if (opts.screen && (root.WHGameReplyView || root.WHReplayAssets?.supports("reply")))
      addTrial("reply", "Charge exposure", (map,drill) => root.WHGameReplyView.mount(map,drill,opts.screen()));
    if (objective && opts.screen && (root.WHGamePressureView || root.WHReplayAssets?.supports("pressure")))
      addTrial("pressure", "Marker count", (map,drill) => root.WHGamePressureView.mount(map,drill,opts.screen(),objective.id));
    if (opts.screen && (root.WHGameOverlaysView || root.WHReplayAssets?.supports("overlays")))
      addTrial("overlays", "Overlays", (map,drill) => root.WHGameOverlaysView.mount(map,drill,opts.screen(),snapshot,terrain));
    if (objective && living.length >= 2 && (root.WHGameLossView || root.WHReplayAssets?.supports("loss")))
      addTrial("loss", "Loss choice", (map,drill) => root.WHGameLossView.mount(map,drill,snapshot,objective.id));
    const unitDamage = game === "aos" && Number.isFinite(snapshot.allocatedDamage)
      ? ' · ' + snapshot.allocatedDamage + ' damage allocated to the unit' : '';
    panel.insertAdjacentHTML("beforeend",
      '<p class="model-source">VTT simulation · ' + living.length + ' of ' + models.length + ' models remain' + unitDamage + '</p>' +
      '<div class="model-columns"><div>' +
      '<div class="model-buttons" role="group" aria-label="Diagram view">' +
      '<button type="button" data-model-view="formation">Formation</button>' +
      '<button type="button" data-model-view="objective">Objective</button>' +
      (canCheck ? '<button type="button" data-model-view="coherency">Coherency</button>' : '') +
      Array.from(trials, ([id,{label}]) =>
        '<button type="button" data-model-view="' + id + '">' + label + '</button>').join("") +
      '<button type="button" data-model-view="route">Route</button>' +
      (routes.length >= 2 ? '<button type="button" data-model-view="compare">Compare routes</button>' : '') + '</div>' +
      '<div data-trial-map hidden></div><figure data-original-models><div data-model-plot></div><figcaption></figcaption></figure>' +
      '<details data-formation-key hidden><summary>Recorded base positions</summary></details>' +
      '<div class="model-buttons" data-model-picker role="group" aria-label="Choose a model">' +
      living.map(m => '<button type="button" data-model-id="' + esc(m.id) + '" aria-label="Model ' + number(m.id) + '">' +
        number(m.id) + '</button>').join("") + '</div>' +
      '<div data-model-stats aria-live="polite"></div></div>' +
      '<div><div data-model-drill></div><div data-route-drill hidden></div><div data-formation-drill hidden></div><div data-trial-drill hidden></div>' +
      '<p class="model-source">Flat VTT practice only. Check terrain, height, visibility, special rules and legal choices at the table.</p>' +
      '<p class="model-source">' + esc(snapshot.rulesVersion) + ' · ' + esc(snapshot.domainVersion) + '</p></div></div>');

    function draw() {
      const comparing = view === "compare", checking = view === "coherency";
      if (!comparing && pair) {
        pair = null;
        query("[data-route-drill]").replaceChildren();
      }
      if (!checking && formation) {
        formation = null;
        query("[data-formation-drill]").replaceChildren();
      }
      query("[data-formation-drill]").hidden = !checking;
      const key = query("[data-formation-key]");
      key.hidden = !checking;
      if (!checking) key.open = false;
      if (checking && !key.querySelector("ul")) {
        key.insertAdjacentHTML("beforeend", '<p>Centres in inches from the upper left, rounded for display.</p>' +
          '<ul class="model-distances">' + living.map(m => '<li><span>Model ' + number(m.id) + '</span><span>(' +
          point(m.pos) + ')</span><span>' + footprint(m.base) + '</span></li>').join("") + '</ul>');
      }
      query("[data-route-drill]").hidden = !comparing;
      const trial = trials.get(view);
      const map = query("[data-trial-map]"), drill = query("[data-trial-drill]");
      query("[data-model-drill]").hidden = comparing || checking || !!trial;
      query("[data-model-picker]").hidden = comparing || checking || !!trial;
      query("[data-original-models]").hidden = query("[data-model-stats]").hidden = !!trial;
      map.hidden = drill.hidden = !trial;
      // Replace both roots when switching so event listeners and answers
      // from one exercise cannot be reused in another.
      if (drill.dataset.trialDrill !== view) {
        drill.dataset.trialDrill = view;
        map.replaceChildren();
        drill.replaceChildren();
        if (trial) {
          map.innerHTML = '<div data-' + view + '-map></div>';
          drill.innerHTML = '<div data-' + view + '-drill></div>';
          trial.render(map.firstChild,drill.firstChild);
        }
      }
      for (const button of panel.querySelectorAll("[data-model-view]")) {
        const choice = button.dataset.modelView;
        button.hidden = (choice === "route" && !routeFor(selected)) || (choice === "objective" && !lesson);
        button.setAttribute("aria-pressed", String(choice === view));
      }
      for (const button of panel.querySelectorAll("[data-model-id]"))
        button.setAttribute("aria-pressed", String(button.dataset.modelId === selected.id));
      if (trial) return;
      query("[data-model-plot]").innerHTML = diagram(living, selected, objective, lesson, view,
        comparing ? checked : revealed, number, pair, formation);
      const caption = view === "objective" ? " · Gold marker · " + objective.name + " (" + point(objective.pos) + ")" +
        (revealed ? " · Dashed range boundary" : "") : comparing ? " · Open circles mark starts" :
        view === "route" ? " · Dashed route from open circle" :
        formation?.omitted ? " · Hypothetical loss · Model " + number(formation.omitted) + " omitted" : "";
      query("figcaption").textContent = "1″ grid · From upper left" + caption;
      inspect();
    }

    function inspect() {
      const stats = query("[data-model-stats]");
      if (formation) {
        stats.textContent = formation.revealed ? "Line = link · Diamond = contact · Dashed ring = too few neighbours" :
          formation.toggle ? "Tap a base to try removing it. Tap it again to restore it." : "";
        return;
      }
      if (pair) {
        stats.innerHTML = '<div class="route-key"><span>Model ' + number(pair.first.id) +
          ' · solid</span><span>Model ' + number(pair.second.id) + ' · dashed</span></div>';
        return;
      }
      const {id,hp,maxHp,base,pos} = selected, row = routeFor(selected);
      let route = "No route supplied at this step.";
      if (row) route = routes.length >= 2 && view !== "route" ? "Recorded route available." :
        "Recorded route · " + root.WHGameModels.roundInches(row.length) + "″ from (" + point(row.path[0]) + ")";
      if (row && view === "route") route += " · Straight " + distance(row.direct) + " · Extra " + distance(row.extra);
      stats.innerHTML = '<p><strong>Model ' + number(id) + '</strong> · ' + esc(hp) + '/' +
        esc(maxHp) + (game === "aos" ? ' health' : ' wounds') + ' · ' + footprint(base) + '</p>' +
        '<p>Position (' + point(pos) + ') · ' + route + '</p>';
    }

    function compare(firstId, secondId) {
      const first = routes.find(r => r.id === firstId) || routes[0];
      const second = routes.find(r => r.id === secondId && r !== first) || routes.find(r => r !== first);
      const next = second && root.WHGameModels.compareRoutes(snapshot, first.id, second.id);
      if (!next) return;
      pair = next;
      checked = false;
      view = "compare";
      selected = living.find(m => m.id === first.id);
      const picker = (side,label) => '<label>' + label + '<select data-route-' + side + '>' +
        routes.map(r => '<option value="' + esc(r.id) + '"' + (pair[side].id === r.id ? ' selected' : '') +
          '>Model ' + number(r.id) + '</option>').join("") + '</select></label>';
      const choice = (key,label) => '<label><input type="radio" name="route" data-route-guess="' + key + '">' + label + '</label>';
      query("[data-route-drill]").innerHTML = '<div class="route-pickers">' + picker("first","Solid path") +
        picker("second","Dashed path") + '</div><fieldset><legend>Which model travelled farther?</legend>' +
        '<p>Follow each centre through every bend. Compare totals to the nearest 0.01″.</p>' +
        '<div class="model-buttons">' + choice("first","Model " + number(first.id)) +
        choice("second","Model " + number(second.id)) + choice("tie","Same") + '</div></fieldset>' +
        '<button type="button" data-route-reveal disabled>Reveal comparison</button>' +
        '<div data-route-result role="status"></div>';
      draw();
    }

    function checkRoutes() {
      const guess = query("[data-route-guess]:checked")?.dataset.routeGuess;
      if (!pair || !guess || checked) return;
      checked = true;
      query("[data-route-drill] fieldset").disabled = true;
      query("[data-route-result]").innerHTML = routeResult(pair,guess,number,game);
      const button = query("[data-route-reveal]");
      button.removeAttribute("data-route-reveal");
      button.setAttribute("data-route-reset","");
      button.textContent = "Try again";
      draw();
    }

    function practice() {
      const drill = query("[data-model-drill]");
      if (!objective) {
        drill.textContent = "No objective positions recorded at this step.";
        return;
      }
      drill.innerHTML = '<label>Objective<select data-model-objective>' +
        objectives.map(o => '<option value="' + esc(o.id) + '">' + esc(o.name) + '</option>').join("") + '</select></label>';
      query("[data-model-objective]").value = objective.id;
      if (!lesson) {
        drill.insertAdjacentHTML("beforeend", "<p>Range practice is unavailable for this objective.</p>");
        return;
      }
      const measured = lesson.rows.filter(row => row.inRange !== null);
      const unknown = lesson.rows.filter(row => row.inRange === null);
      const warning = unknown.length ? '<ul>' + unknown.map(row => '<li>Model ' + number(row.id) + ' · ' +
        esc(row.reason) + '</li>').join("") + '</ul>' : '';
      drill.insertAdjacentHTML("beforeend", warning + (measured.length ?
        '<fieldset><legend>Which bases are within ' + inches(lesson.radius) + ' of the marker?</legend>' +
        '<p>Measure to the edge of the 40 mm marker, even if inactive. Leave all unchecked for none.</p><div class="model-buttons">' +
        measured.map(row => '<label><input type="checkbox" data-model-guess value="' + esc(row.id) +
          '" aria-label="Model ' + number(row.id) + ' in range">' + number(row.id) + '</label>').join("") +
        '</div></fieldset><button type="button" data-model-reveal>Reveal distances</button>' +
        '<div data-model-result role="status"></div>' :
        '<p>No measurable bases for this exercise.</p>'));
    }

    function reveal() {
      const guessed = new Set();
      for (const input of panel.querySelectorAll("[data-model-guess]")) {
        if (input.checked) guessed.add(input.value);
        input.disabled = true;
      }
      revealed = true;
      view = "objective";
      draw();
      const measured = lesson.rows.filter(row => row.inRange !== null);
      const matches = row => guessed.has(row.id) === row.inRange;
      const total = measured.filter(matches).length;
      query("[data-model-result]").innerHTML =
        '<p><strong>' + total + ' of ' + measured.length + ' estimates matched.</strong></p>' +
        '<ul class="model-distances">' + measured.map(row =>
          '<li><span>Model ' + number(row.id) + '</span><span>' + gapLabel(row, lesson.radius) + '</span><strong>' +
          (row.inRange ? 'In range' : 'Outside') + '</strong>' + (matches(row) ? '' : '<span>Recheck</span>') + '</li>'
        ).join("") + '</ul><ul>' + lesson.checks.map(cue => '<li>' + esc(cue) + '</li>').join("") + '</ul>';
      const button = query("[data-model-reveal]");
      button.removeAttribute("data-model-reveal");
      button.setAttribute("data-model-reset","");
      button.textContent = "Try again";
    }

    panel.addEventListener("change", event => {
      if (event.target.matches("[data-route-guess]")) {
        query("[data-route-reveal]").disabled = false;
        return;
      }
      if (event.target.matches("[data-route-first],[data-route-second]")) {
        const first = event.target.hasAttribute("data-route-first"), id = event.target.value;
        if (first) compare(id, id === pair.second.id ? pair.first.id : pair.second.id);
        else compare(id === pair.first.id ? pair.second.id : pair.first.id, id);
        chosenModelId = selected.id;
        query(first ? "[data-route-first]" : "[data-route-second]").focus({preventScroll:true});
        return;
      }
      if (!event.target.matches("[data-model-objective]")) return;
      objective = objectives.find(o => o.id === event.target.value);
      chosenObjectiveId = objective?.id;
      loadLesson();
      practice();
      draw();
      query("[data-model-objective]").focus({preventScroll:true});
    });
    panel.addEventListener("click", event => {
      if (event.target.closest("[data-formation-drill],[data-trial-map],[data-trial-drill]")) return;
      const target = event.target.closest("button, [data-model-pin]");
      if (!target) return;
      if (target.hasAttribute("data-route-reveal")) checkRoutes();
      else if (target.hasAttribute("data-route-reset")) {
        compare(pair.first.id,pair.second.id);
        query("[data-route-guess]").focus({preventScroll:true});
      } else if (target.hasAttribute("data-model-reveal")) reveal();
      else if (target.hasAttribute("data-model-reset")) {
        revealed = false;
        practice();
        draw();
        query("[data-model-guess]").focus({preventScroll:true});
      } else if (target.dataset.modelView === "compare") {
        controls.compareRoutes();
      } else if (target.dataset.modelView === "coherency") {
        if (formation) return;
        view = "coherency";
        formation = root.WHGameFormationView.mount(query("[data-formation-drill]"),snapshot,number,draw);
        draw();
      } else if (target.dataset.modelView) {
        view = target.dataset.modelView;
        draw();
      } else {
        const id = target.dataset.modelId || target.dataset.modelPin;
        if (formation) { formation.toggle?.(id); return; }
        selected = living.find(m => m.id === id) || selected;
        chosenModelId = selected.id;
        if (pair && routeFor(selected)) {
          if (id !== pair.first.id) compare(id,id === pair.second.id ? pair.first.id : pair.second.id);
          return;
        }
        if (view === "compare" || (view === "route" && !routeFor(selected))) view = "formation";
        draw();
      }
    });
    draw();
    practice();
    return controls;
  }
  root.WHGameModelView = {mount,diagram};
  if (typeof module !== "undefined") module.exports = root.WHGameModelView;
})(typeof globalThis !== "undefined" ? globalThis : this);
