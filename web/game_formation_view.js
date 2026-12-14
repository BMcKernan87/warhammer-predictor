/* Practice one revealed unit. A hypothetical loss only changes this diagram.
 * The caller drops this view whenever the unit, step or exercise changes. */
(function (root) {
  "use strict";
  const yn = value => value ? "yes" : "no";
  const answer = (key, title) => '<fieldset><legend>' + title + '</legend><div class="model-buttons">' +
    ["yes","no"].map(value => '<label><input type="radio" name="formation-' + key + '" data-formation-' + key +
      '="' + value + '">' + (value === "yes" ? "Yes" : "No") + '</label>').join("") + '</div></fieldset>';

  function instructions(game, check) {
    if (!check.required) return "A single survivor needs no neighbour in this practice check.";
    if (game === "40k")
      return "40K practice · Each base needs a neighbour within 2″. Keep one connected group with every pair within 9″.";
    return "AoS practice · Make one connected group. Each base needs " +
      (check.required === 2 ? "two neighbours" : "one neighbour") +
      " within 0.5″. The requirement changes at seven survivors.";
  }

  function gapLabel(pair, check, game) {
    const rounded = root.WHGameModels.roundInches(pair.gap);
    if (pair.gap === 0) return "0″";
    if (rounded === 0) return "&lt;0.01″";
    if (pair.gap > check.near + 1e-6 && rounded === check.near) return "&gt;" + check.near + "″";
    if (game === "40k" && rounded === 9 && pair.gap > 9) return "&gt;9″";
    return rounded.toFixed(2) + "″";
  }

  function feedback(before, check, omitted, guess, contact, number, game) {
    const {rows,groups,pairs,required,coherent,widest,overSpan} = check;
    const ids = list => list.map(number).join(", ");
    const pairName = p => number(p.a) + " and " + number(p.b);
    const label = p => gapLabel(p,check,game);
    const short = rows.filter(r => r.neighbors.length < required);
    const touching = pairs.filter(p => p.touching);
    let html = '<p data-formation-verdict="' + yn(coherent) + '"><strong>' +
      (yn(coherent) === guess ? "Correct. " : "Check the links. ") +
      (coherent ? "In coherency." : "Out of coherency.") + '</strong></p>';
    if (omitted) {
      const lost = before.rows.find(m => m.id === omitted);
      html += '<p>The recorded formation ' + (before.coherent ? "passed" : "failed") + " this check. " +
        (lost.neighbors.length ? "Removing model " + number(omitted) + " breaks its links to " + ids(lost.neighbors) + "." :
          "Model " + number(omitted) + " had no links.") +
        (before.required === 2 && required === 1 ? " With six left, each base needs just one neighbour." : "") + '</p>';
    }
    if (short.length) html += '<p>' + short.map(row => "Model " + number(row.id) +
      (row.neighbors.length ? " has only one neighbour." : " is isolated.")).join(" ") + '</p>';
    if (groups.length > 1) {
      const closest = pairs.filter(p => !groups.some(g => g.includes(p.a) && g.includes(p.b)))
        .reduce((best,p) => p.gap < best.gap ? p : best);
      html += '<p>' + groups.length + ' separate groups · ' + groups.map(ids).join(" / ") +
        '. The closest break is between models ' + pairName(closest) + ' at ' + label(closest) + '.</p>';
    } else if (required && !short.length) html += '<p>Every base has enough neighbours in one connected group.</p>';
    if (game === "40k" && widest)
      html += '<p>Widest gap · ' + label(widest) + ' between models ' + pairName(widest) +
        (overSpan ? ' exceeds the 9″ limit.' : ' is within the 9″ limit.') + '</p>';
    if (pairs.length) {
      html += '<p data-formation-touching="' + yn(touching.length) + '">' +
        (contact ? (contact === yn(touching.length) ? "Contact prediction correct. " : "Recheck contact. ") : "") +
        (touching.length ? "Bases in contact · " + touching.map(pairName).join(" / ") + "." :
          "No bases touch.") + ' A link can cross a gap.</p>';
      html += '<details><summary>Check base gaps</summary><ul class="model-distances">' +
        pairs.map(p => '<li><span>' + pairName(p) + '</span><span>' + label(p) + '</span><strong>' +
          (p.touching ? 'Touching' : p.linked ? 'Linked' : 'No link') + '</strong></li>').join("") +
        '</ul></details>';
    }
    html += '<p><strong>At the table</strong> · ' + (game === "40k" ?
      "Check the gap across the line as well as the nearest neighbour before removing a model." :
      "Count survivors again after losses, then check each base and any warscroll exceptions.") + '</p>';
    return html;
  }

  function mount(host, snapshot, number, draw) {
    const before = root.WHGameModels.formation(snapshot);
    const unavailable = () => {
      host.textContent = before?.reason || "Unresolved. This check needs complete source positions and round bases.";
      return {};
    };
    if (!before || before.reason) return unavailable();
    const state = {omitted:null, revealed:false, check:before};
    host.innerHTML = '<label>Formation to check<select data-formation-omit></select></label>' +
      '<p class="model-source">Try a loss without changing the replay. This checks spacing within one unit only.</p>' +
      '<div data-formation-question></div><div data-formation-result role="status"></div>';
    const q = s => host.querySelector("[data-formation-" + s + "]");
    const select = q("omit");
    const option = (value,text) => {
      const node = host.ownerDocument.createElement("option");
      node.value = value;
      node.textContent = text;
      select.append(node);
    };
    option("","As recorded");
    for (const {id} of before.rows) option(id,"Remove model " + number(id));
    function start() {
      state.omitted = select.value || null;
      state.check = state.omitted ? root.WHGameModels.formation(snapshot,state.omitted) : before;
      state.revealed = false;
      const body = q("question");
      q("result").replaceChildren();
      if (!state.check || state.check.reason) {
        body.textContent = state.check?.reason || "Unresolved. Choose a recorded survivor.";
        return;
      }
      body.innerHTML = '<p>' + instructions(snapshot.game,state.check) + '</p>' +
        answer("guess","Is the unit in coherency?") +
        (state.check.pairs.length ? answer("contact","Do any bases touch? (optional)") : "") +
        '<button type="button" data-formation-reveal disabled>Reveal links</button>';
      const button = q("reveal");
      body.onchange = () => { button.disabled = !body.querySelector("[data-formation-guess]:checked"); };
      button.onclick = () => {
        if (state.revealed) {
          start();
          draw();
          q("guess").focus({preventScroll:true});
          return;
        }
        const guess = body.querySelector("[data-formation-guess]:checked")?.dataset.formationGuess;
        if (!guess) return;
        const contact = body.querySelector("[data-formation-contact]:checked")?.dataset.formationContact;
        state.revealed = true;
        for (const group of body.querySelectorAll("fieldset")) group.disabled = true;
        button.removeAttribute("data-formation-reveal");
        button.setAttribute("data-formation-reset","");
        button.textContent = "Try again";
        q("result").innerHTML = feedback(before,state.check,state.omitted,guess,contact,number,snapshot.game);
        draw();
      };
    }
    state.toggle = id => {
      if (!before.rows.some(row => row.id === id)) return;
      select.value = id === state.omitted ? "" : id;
      start();
      draw();
    };
    select.onchange = () => { start(); draw(); };
    start();
    return state;
  }

  root.WHGameFormationView = {mount};
})(typeof globalThis !== "undefined" ? globalThis : this);
