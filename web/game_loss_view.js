/* Preserve the recorded badges and scale when switching trial losses. */
(function (root) {
  "use strict";
  function feedback(result, guess, number, game) {
    const {before,covered,first,second,winner} = result;
    const verdict = winner === "neither" ? "Neither formation passes." :
      winner === "tie" ? "Both pass and keep the same count." :
      first.coherent !== second.coherent ? "Only the formation without model " + number(result[winner].id) + " passes." :
      "Both pass. Losing model " + number(result[winner].id) + " leaves more bases in range.";
    const detail = ({id,check,inRange,count}) => {
      const short = check.rows.filter(r => r.neighbors.length < check.required);
      const issues = [];
      if (check.groups.length > 1) issues.push(check.groups.length + " separate groups");
      if (short.length) issues.push("too few neighbours for " + short.map(m => number(m.id)).join(", "));
      if (check.overSpan) issues.push("a gap over 9″");
      return '<li><strong>Without #' + number(id) + '</strong> · ' + (check.coherent ? "In coherency" : "Fails coherency") +
        '. ' + count + ' in range' + (count ? ' (' + inRange.map(number).join(", ") + ')' : '') + '.' +
        (issues.length ? ' Check for ' + issues.join(" and ") + '.' : '') + '</li>';
    };
    return '<p data-loss-winner="' + winner + '"><strong>' + (guess === winner ? 'Correct. ' : 'Recheck. ') + verdict +
      '</strong></p><p>Before either loss · ' + (before.coherent ? "in" : "out of") + ' coherency, ' +
      covered.length + ' in range.</p><ul>' + detail(first) + detail(second) + '</ul>' +
      '<p><strong>At the table</strong> · ' + (game === "40k" ?
        "Check wound allocation and the OC of each survivor before choosing." :
        "Recount neighbours after removing a model. Check damage allocation and Control at the battleplan’s scoring step.") + '</p>';
  }

  function mount(map, host, snapshot, objectiveId) {
    map.replaceChildren();
    host.replaceChildren();
    const living = snapshot.models.filter(m => m.hp > 0);
    if (living.length < 2 || !snapshot.objectives.length) {
      host.textContent = "This exercise needs a marker and two surviving models.";
      return;
    }
    const number = id => snapshot.models.findIndex(m => m.id === id) + 1;
    const q = key => host.querySelector("[data-loss-" + key + "]");
    host.innerHTML = '<label>Objective<select data-loss-objective></select></label>' +
      '<div class="route-pickers"><label>Option 1<select data-loss-first></select></label>' +
      '<label>Option 2<select data-loss-second></select></label></div>' +
      '<p>Try one loss at a time. Keep the unit in coherency, then keep the most bases within 3″ of the marker edge. ' +
      'If both fail coherency, choose Neither.</p><div data-loss-quiz></div><div data-loss-result role="status"></div>' +
      '<p class="model-source">These trials leave the replay intact. Check casualty eligibility, marker activity and control separately.</p>';
    const add = (key, value, label) => {
      const option = host.ownerDocument.createElement("option");
      option.value = value;
      option.textContent = label;
      q(key).append(option);
    };
    for (const o of snapshot.objectives) add("objective",o.id,o.name);
    if (snapshot.objectives.some(o => o.id === objectiveId)) q("objective").value = objectiveId;
    for (const key of ["first","second"]) for (const m of living) add(key,m.id,"Model " + number(m.id));
    q("second").selectedIndex = 1;

    function trial() {
      const objective = snapshot.objectives.find(o => o.id === q("objective").value);
      const a = q("first").value, b = q("second").value, quiz = q("quiz");
      const result = root.WHGameLoss.compare(snapshot,objective?.id,a,b);
      q("result").replaceChildren();
      map.replaceChildren();
      if (result.reason) { quiz.textContent = result.reason; return; }
      const {first,second,lesson} = result;
      const point = pos => "(" + pos.map(n => n.toFixed(2)).join(", ") + ")";
      map.innerHTML = '<div data-loss-board></div><div data-loss-switch class="model-buttons"></div>' +
        '<p class="model-source" data-loss-caption></p><details><summary>Recorded positions and diameters</summary>' +
        '<p>Centres in inches from the upper left, rounded for display.</p><ul class="model-distances">' +
        '<li><span>Marker</span><span>' + point(objective.pos) + '</span><span>40 mm</span></li>' +
        living.map(m => '<li><span>Model ' + number(m.id) + '</span><span>' + point(m.pos) +
          '</span><span>' + m.base.widthMm + ' mm</span></li>').join("") + '</ul></details>';
      const board = map.querySelector("[data-loss-board]"), buttons = map.querySelector("[data-loss-switch]");
      function draw(key) {
        const loss = result[key];
        const selected = living.find(m => m.id === (loss?.id || a));
        const formation = loss ? {omitted:loss.id,check:loss.check,revealed:true} : null;
        board.innerHTML = root.WHGameModelView.diagram(living,selected,objective,lesson,"objective",!!loss,number,null,formation);
        if (!loss) board.querySelector('[data-model-pin="' + b + '"]').classList.add("model-secondary");
        for (const btn of buttons.children) btn.setAttribute("aria-pressed",String(btn.dataset.lossShow === key));
        map.querySelector("[data-loss-caption]").textContent = loss ?
          "Without model " + number(loss.id) + " · Lines link neighbours. The dashed gold circle shows marker range." +
          (loss.check.rows.some(m => m.neighbors.length < loss.check.required) ? " Small dashed rings flag too few neighbours." : "") :
          "Compare losing model " + number(a) + " or " + number(b) + ". Each grid square is 1″.";
      }
      draw();
      const instructions = !first.check.required ? "A lone survivor needs no neighbour." :
        snapshot.game === "40k" ? "40K · One connected group, a neighbour within 2″ per base and no gap over 9″." :
        "AoS · One connected group. Each survivor needs " + (first.check.required === 2 ? "two neighbours" : "one neighbour") +
        " within 0.5″. The requirement changes at seven survivors.";
      const options = {first:"Model " + number(a),second:"Model " + number(b),tie:"Tie",neither:"Neither"};
      quiz.innerHTML = '<p class="model-source">' + instructions + '</p><fieldset><legend>Which loss meets the goal best?</legend>' +
        '<div class="model-buttons">' + Object.entries(options).map(([key,label]) =>
          '<label><input type="radio" name="loss-guess" data-loss-guess value="' + key + '">' + label + '</label>').join("") +
        '</div></fieldset><button type="button" data-loss-reveal disabled>Reveal comparison</button>';
      const button = q("reveal");
      const guess = () => quiz.querySelector("[data-loss-guess]:checked")?.value;
      quiz.onchange = () => { button.disabled = !guess(); };
      button.onclick = () => {
        if (button.hasAttribute("data-loss-reset")) {
          trial();
          q("guess").focus({preventScroll:true});
          return;
        }
        if (!guess()) return;
        quiz.querySelector("fieldset").disabled = true;
        q("result").innerHTML = feedback(result,guess(),number,snapshot.game);
        buttons.innerHTML = [first,second].map((loss,i) =>
          '<button type="button" data-loss-show="' + (i ? "second" : "first") + '">Without #' + number(loss.id) + '</button>').join("");
        for (const btn of buttons.children) btn.onclick = () => draw(btn.dataset.lossShow);
        draw(guess() === "second" ? "second" : "first");
        button.removeAttribute("data-loss-reveal");
        button.setAttribute("data-loss-reset","");
        button.textContent = "Try again";
      };
      for (const [key,other,previous] of [["first","second",a],["second","first",b]]) {
        q(key).onchange = () => {
          if (q(key).value === q(other).value) q(other).value = previous;
          trial();
        };
      }
    }
    q("objective").onchange = trial;
    trial();
  }
  root.WHGameLossView = {mount};
})(typeof globalThis !== "undefined" ? globalThis : this);
