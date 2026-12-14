/* Optional VTT close-up. Only the inspected source snapshot enters this view.
 * Guesses live for one mount and one objective. No replay or study data changes. */
(function (root) {
  "use strict";
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const inches = n => +n.toFixed(2) + "″";
  const point = p => p.map(inches).join(", ");
  const hasRoute = model => model?.path?.length > 1;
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
  function diagram(living, selected, objective, lesson, view, revealed, number) {
    const route = view === "route" ? selected.path : null;
    const marker = view === "objective" ? objective : null;
    const extents = living.map(m => [m.pos, m.base.widthMm / 50.8, m.base.heightMm / 50.8]);
    // Reserve the full practice circle up front. Revealing it should neither
    // move the models across the screen nor clip the boundary at the edge.
    if (marker) {
      const radius = lesson.markerRadius + lesson.radius;
      extents.push([marker.pos,radius,radius]);
    }
    if (route) for (const pos of route) extents.push([pos,0,0]);
    const bounds = axis => [
      Math.min(...extents.map(e => e[0][axis] - e[1+axis])) - 1,
      Math.max(...extents.map(e => e[0][axis] + e[1+axis])) + 1
    ];
    const [left,right] = bounds(0), [top,bottom] = bounds(1);
    const scale = Math.min(600 / (right-left), 360 / (bottom-top), 60);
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
    if (route) {
      svg += '<polyline class="model-route" points="' + route.map(p => [x(p[0]),y(p[1])].join(",")).join(" ") + '"/>' +
        '<circle class="model-origin" ' + coords(route[0]) + ' r="6"/>';
    }
    // Draw the selected base last. The numbered buttons duplicate every SVG
    // target for keyboard access and for small or overlapping footprints.
    for (const m of [...living.filter(m => m !== selected), selected]) {
      const rx = m.base.widthMm / 50.8 * scale, ry = m.base.heightMm / 50.8 * scale;
      const r = Math.min(rx,ry);
      svg += '<g data-model-pin="' + esc(m.id) + '"' + (m === selected ? ' class="model-selected"' : '') + '>' +
        '<ellipse ' + coords(m.pos) + ' rx="' + rx + '" ry="' + ry + '"/>' +
        (r >= 10 ? '<text x="' + x(m.pos[0]) + '" y="' + y(m.pos[1]) + '" font-size="' + Math.min(24,1.22*r) +
          '">' + number(m.id) + '</text>' : '') + '</g>';
    }
    return '<svg data-model-board aria-hidden="true" viewBox="0 0 600 360">' + svg + '</svg>';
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
    function loadLesson() {
      revealed = false;
      lesson = objective && root.WHGameModels?.lesson(snapshot, objective.id);
      view = lesson ? "objective" : "formation";
    }
    loadLesson();
    const unitDamage = game === "aos" && Number.isFinite(snapshot.allocatedDamage)
      ? ' · ' + snapshot.allocatedDamage + ' damage allocated to the unit' : '';
    panel.insertAdjacentHTML("beforeend",
      '<p class="model-source">VTT simulation · ' + living.length + ' of ' + models.length + ' models remain' + unitDamage + '</p>' +
      '<div class="model-columns"><div>' +
      '<div class="model-buttons" role="group" aria-label="Diagram view">' +
      '<button type="button" data-model-view="formation">Formation</button>' +
      '<button type="button" data-model-view="objective">Objective</button>' +
      '<button type="button" data-model-view="route">Route</button></div>' +
      '<figure><div data-model-plot></div><figcaption></figcaption></figure>' +
      '<div class="model-buttons" role="group" aria-label="Choose a model">' +
      living.map(m => '<button type="button" data-model-id="' + esc(m.id) + '" aria-label="Model ' + number(m.id) + '">' +
        number(m.id) + '</button>').join("") + '</div>' +
      '<div data-model-stats aria-live="polite"></div></div>' +
      '<div><div data-model-drill></div>' +
      '<p class="model-source">Even inactive markers can be measured. This flat view leaves out terrain, height and visibility. Check control, scoring and legal moves at the table.</p>' +
      '<p class="model-source">' + esc(snapshot.rulesVersion) + ' · ' + esc(snapshot.domainVersion) + '</p></div></div>');

    function draw() {
      for (const button of panel.querySelectorAll("[data-model-view]")) {
        const choice = button.dataset.modelView;
        button.hidden = (choice === "route" && !hasRoute(selected)) || (choice === "objective" && !lesson);
        button.setAttribute("aria-pressed", String(choice === view));
      }
      for (const button of panel.querySelectorAll("[data-model-id]"))
        button.setAttribute("aria-pressed", String(button.dataset.modelId === selected.id));
      query("[data-model-plot]").innerHTML = diagram(living, selected, objective, lesson, view, revealed, number);
      const caption = view === "objective" ? " · Gold marker · " + objective.name + " (" + point(objective.pos) + ")" +
        (revealed ? " · Dashed range boundary" : "") : view === "route" ? " · Dashed route from open circle" : "";
      query("figcaption").textContent = "1″ grid · From upper left" + caption;
    }

    function inspect() {
      const {id,hp,maxHp,base,pos,path} = selected;
      let route = "No route supplied at this step.";
      if (hasRoute(selected)) {
        const length = path.slice(1).reduce((sum,p,i) => sum + Math.hypot(p[0]-path[i][0],p[1]-path[i][1]),0);
        route = "Recorded route · " + inches(length) + " from (" + point(path[0]) + ")";
      }
      query("[data-model-stats]").innerHTML = '<p><strong>Model ' + number(id) + '</strong> · ' + esc(hp) + '/' +
        esc(maxHp) + (game === "aos" ? ' health' : ' wounds') + ' · ' + footprint(base) + '</p>' +
        '<p>Position (' + point(pos) + ') · ' + route + '</p>';
      if (view === "route" && !hasRoute(selected)) view = "formation";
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
        '<p>Measure to the edge of the 40 mm marker. Leave all unchecked for none.</p><div class="model-buttons">' +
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
      if (!event.target.matches("[data-model-objective]")) return;
      objective = objectives.find(o => o.id === event.target.value);
      chosenObjectiveId = objective?.id;
      loadLesson();
      practice();
      draw();
      query("[data-model-objective]").focus({preventScroll:true});
    });
    panel.addEventListener("click", event => {
      const target = event.target.closest("button, [data-model-pin]");
      if (!target) return;
      if (target.hasAttribute("data-model-reveal")) reveal();
      else if (target.hasAttribute("data-model-reset")) {
        revealed = false;
        practice();
        draw();
        query("[data-model-guess]").focus({preventScroll:true});
      } else if (target.dataset.modelView) {
        view = target.dataset.modelView;
        draw();
      } else {
        const id = target.dataset.modelId || target.dataset.modelPin;
        selected = living.find(m => m.id === id) || selected;
        chosenModelId = selected.id;
        inspect();
      }
    });
    inspect();
    practice();
    return controls;
  }
  root.WHGameModelView = {mount};
  if (typeof module !== "undefined") module.exports = root.WHGameModelView;
})(typeof globalThis !== "undefined" ? globalThis : this);
