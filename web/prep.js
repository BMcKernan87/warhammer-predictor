/* Opponents and plans (R5): the opponent portfolio, matchup playbooks written
 * plan-first, a battle card to print or save with a timed brief, and list
 * experiments. Everything personal is kept in the coaching record (coach_record.js).
 * Nothing here estimates win rates; examples are practice, not results. */
(function (root) {
  "use strict";
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const R = () => root.WHRecord, PF = () => root.WHPortfolio || (typeof module !== "undefined" && require("./portfolio.js"));
  const sys = g => (g === "aos" ? "AoS" : "40K");
  const SKILLS = {"40k": ["Scoring", "Denial", "Roles", "Delivery", "Counterplay", "Timing", "Precision", "Reserves", "Battle-shock", "Endgame", "Measuring", "Resources"],
    aos: ["Scoring", "Roles", "Deployment", "Trading", "Priority", "Delivery", "Damage", "Magic", "Banish", "Movement", "Commands", "Timing", "Measuring"]};
  // Turn-order branches: 40K picks who goes first for the whole game; AoS rolls priority each round.
  const BRANCH = {"40k": ["If you go first", "If you go second"], aos: ["If you take the first turn", "If they take the first turn (or win priority when it hurts you)"]};
  const FIELDS = ["firstOpen", "firstReply", "firstRevise", "secondOpen", "secondReply", "secondRevise", "failure", "endgame", "unverified"];
  let ui = {open: null, timer: null, left: 0, expOpen: null};

  // Guided setup, the saved form and the printed card use the same readiness test.
  function missing(b) {
    const m = [];
    if (!b?.opponent?.trim()) m.push("an opponent");
    if (!b?.plan?.trim()) m.push("your plan");
    if (!b?.firstOpen?.trim() || !b?.secondOpen?.trim()) m.push("both turn-order openings");
    if (!b?.firstReply?.trim() || !b?.secondReply?.trim()) m.push("their reply in each branch");
    if (!b?.failure?.trim()) m.push("a failure plan");
    if (!b?.factsVerified || b.unverified?.trim()) m.push("verification of the facts");
    return m;
  }
  function readiness(b) {
    const m = missing(b);
    return m.length ? "Draft · Still missing: " + m.join(", ") + "." : "Ready · Complete plan with both replies and verified facts.";
  }
  // Line-level change between two lists; lines outside the target package are flagged (WC-042).
  function diff(before, after, target = "") {
    const norm = s => s.replace(/^[•\-\s]+/, "").replace(/\s+/g, " ").trim();
    const count = text => { const m = new Map(); for (const l of String(text || "").split("\n").map(norm).filter(Boolean)) m.set(l, (m.get(l) || 0) + 1); return m; };
    const a = count(before), b = count(after), out = [];
    const tgt = String(target || "").toLowerCase().split(/[,;\n]/).map(s => s.trim()).filter(Boolean);
    const inTarget = l => tgt.some(t => l.toLowerCase().includes(t));
    for (const [l, n] of a) for (let i = (b.get(l) || 0); i < n; i++) out.push({change: "removed", line: l, target: inTarget(l)});
    for (const [l, n] of b) for (let i = (a.get(l) || 0); i < n; i++) out.push({change: "added", line: l, target: inTarget(l)});
    return out;
  }
  function cardText(b, army) {
    const [f, s] = BRANCH[b.game];
    // The card names the army and version the plan was written for, never
    // whichever army is selected now.
    const ver = army?.missing ? "army no longer saved" : army?.unrecorded ? "army not recorded" : army ? army.name || army.faction : "army not saved";
    const v = army?.pinV ? " v" + army.pinV : army?.versions?.length ? " v" + army.versions[army.versions.length - 1].v : "";
    const rules = b.bundle?.date ? "rules data " + b.bundle.date : "rules data date unknown";
    return [`PIP BATTLE CARD · ${sys(b.game)} · vs ${b.opponent}`, `${ver}${v} · ${rules}`, readiness(b), "",
      ...(b.mission ? ["MISSION: " + b.mission] : []), ...(b.keyUnits ? ["KEY UNITS: " + b.keyUnits] : []), ...(b.threats ? ["THEY THREATEN: " + b.threats] : []),
      "PLAN: " + b.plan, "",
      f.toUpperCase() + ": " + (b.firstOpen || "—"), "  Their reply: " + (b.firstReply || "—"), "  Then: " + (b.firstRevise || "—"), "",
      s.toUpperCase() + ": " + (b.secondOpen || "—"), "  Their reply: " + (b.secondReply || "—"), "  Then: " + (b.secondRevise || "—"), "",
      "IF IT FAILS: " + (b.failure || "—"), "ENDGAME: " + (b.endgame || "—"), b.factsVerified && !b.unverified ? "FACTS VERIFIED" : "NOT YET CHECKED: " + (b.unverified || "Verification pending"),
      "PRACTICE FOCUS: " + (b.focus || "—")].join("\n");
  }
  /* The card for paper (burndown 149): the same saved words as cardText, laid out for one sheet. notes: false leaves out the
   * player's own notes to self (facts not checked, practice focus). */
  function printCard(b, army, {notes = true, day = ""} = {}) {
    const [f, s] = BRANCH[b.game], head = cardText(b, army).split("\n").slice(0, 2), t = x => esc(x || "Not written yet"), row = (k, v) => v ? `<p><b>${k}</b> ${esc(v)}</p>` : "";
    const open = (title, k) => `<div><h2>${esc(title)}</h2><p>${t(b[k + "Open"])}</p><p><b>Their reply</b> ${t(b[k + "Reply"])}</p><p><b>Then</b> ${t(b[k + "Revise"])}</p></div>`;
    const cue = [b.mission, b.endgame].filter(Boolean).join(". Last round: ");
    return `<header><h1>vs ${esc(b.opponent)}</h1><p>${esc(sys(b.game))} · ${esc(head[1])}${day ? " · printed " + esc(day) : ""}</p></header>
      <p><b>Plan</b> ${t(b.plan)}</p>${row("Key units", b.keyUnits)}${row("They threaten", b.threats)}
      <div class="two">${open(f, "first")}${open(s, "second")}</div>
      <p class="cue"><b>Scoring</b> ${t(cue)}</p><p class="cue"><b>If it fails</b> ${t(b.failure)}</p>
      ${notes ? `<footer>${b.factsVerified && !b.unverified ? "<p><b>Facts verified</b></p>" : row("Not checked yet", b.unverified || "Verification pending")}${row("Practice focus", b.focus)}</footer>` : ""}`;
  }
  const PAPER = {letter: {label: "Letter", css: "letter", w: 215.9, h: 279.4}, a4: {label: "A4", css: "A4", w: 210, h: 297}}, MARGIN = 12;
  const paper = () => { try { const v = root.localStorage.getItem("wh-card-paper"); if (PAPER[v]) return v; } catch (_) {} return /^en-(US|CA)|^es-MX/i.test(root.navigator?.language || "") ? "letter" : "a4"; };
  // Put the card on the page out of sight, at the paper's real width, and see whether it is taller than one sheet.
  function layCard(html, size) {
    const P = PAPER[size], doc = root.document; doc.querySelector(".pip-print")?.remove();
    const el = doc.createElement("section"); el.className = "pip-print"; el.setAttribute("aria-hidden", "true"); el.style.width = P.w - 2 * MARGIN + "mm";
    el.innerHTML = `<style>@page{size:${P.css};margin:${MARGIN}mm}</style>${html}`; doc.body.appendChild(el);
    const px = (P.h - 2 * MARGIN) * 96 / 25.4, tall = el.getBoundingClientRect().height;
    return {el, pages: Math.max(1, Math.ceil((tall - 1) / px))};
  }
  function printIt(el) {
    const doc = root.document, end = () => { doc.documentElement.classList.remove("pip-printing"); el.remove(); };
    doc.documentElement.classList.add("pip-printing"); root.addEventListener("afterprint", end, {once: true});
    try { root.print(); } catch (e) { end(); throw e; }
  }
  // Resolve the army a playbook was saved with.
  function planArmy(b) {
    if (!b?.army?.id) return {unrecorded: true};
    const a = R()?.armies(b.game).find(x => x.id === b.army.id);
    if (!a) return {missing: true};
    return {...a, pinV: a.versions.some(x => x.v === b.army.v) ? b.army.v : null};
  }
  async function save(text, name, msg) {
    let downloads = null;
    try { downloads = typeof root.claude !== "undefined" && root.claude?.use ? await root.claude.use("downloads") : null; } catch (_) { downloads = null; }
    try {
      if (downloads) { await downloads.save({filename: name, data: text}); msg.textContent = "Offered as " + name + "."; return; }
      const url = URL.createObjectURL(new Blob([text], {type: "text/plain"}));
      const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      msg.textContent = "Saved as " + name + ".";
    } catch (_) { msg.textContent = "The download was declined or blocked."; }
  }

  function rematches(c) {
    if (!R().opponents) return "";
    const rows = R().opponents(c.game), s = c.setup || {}, side = c.opp;
    const faction = s["f" + side], det = s["d" + side];
    return `<details class="pip-plan-opp" data-rematches${ui.rematches ? " open" : ""}><summary>Returning opponents · ${rows.length} saved versions</summary>
      ${faction && s["l" + side]?.trim() ? `<p>Save the list in setup for ${esc(faction)}${det ? " · " + esc(det) : ""}. Use the same nickname for a new version. Leave out personal information.</p>
        <label>Roster nickname<input data-opp-name maxlength="80" placeholder="Friday league"></label>
        <button type="button" class="lnk" data-opp-save>Save opposing list</button>` : "<p>Add their roster in setup to save it here.</p>"}
      <p class="src" data-opp-msg role="status"></p>
      ${rows.map(o => `<details><summary>${esc(PF().label(o))}</summary><pre>${esc(o.text)}</pre>
        <div class="tools"><button type="button" class="lnk" data-opp-load="${esc(o.id)}">Load this version</button>
        <button type="button" class="go sm" data-opp-prep="${esc(o.id)}">Prepare against this version</button></div></details>`).join("")}</details>`;
  }
  function portfolioHTML(c) {
    return `<div class="pip-card"><h3>Opponents to prepare for · ${sys(c.game)}</h3>
      <div class="tools"><button type="button" class="go sm" data-prep-session>Prepare for a game</button></div>
      ${rematches(c)}
      <p class="src">Eight different ways an opponent tries to win. Practise against all of them, not only mirror matches. ${esc(PF().NOTE)}</p>
      <details class="pip-plan-opp" data-gauntlet-card${ui.gauntlet ? " open" : ""}><summary><b>Check your list against all eight</b> · and find a swap</summary><div data-gauntlet></div></details>
      ${PF().list(c.game).map(p => `<details class="pip-plan-opp"><summary><b>${esc(p.plan)}</b> · ${esc(p.faction)}${p.detachment ? " · " + esc(p.detachment) : ""}</summary>
        <p><b>How it tries to win</b></p><ul>${p.goals.map(g => `<li>${esc(g)}</li>`).join("")}</ul>
        <p><b>Replies to expect</b></p><ul>${p.replies.map(g => `<li>${esc(g)}</li>`).join("")}</ul>
        <p><b>It punishes</b> · ${esc(p.punishes)}</p><p class="src">Practise · ${p.practise.map(esc).join(", ")}</p>
        <div class="tools"><button type="button" class="go sm" data-prep-play="${esc(p.id)}">Write a playbook</button><button type="button" class="lnk" data-prep-load="${esc(p.id)}">Load as the opponent</button></div></details>`).join("")}</div>`;
  }
  function playbookForm(c, b, opp) {
    const [f, s] = BRANCH[c.game], first = !b || !b.id;
    const area = (k, label, ph) => `<label>${esc(label)}<textarea data-pb="${k}" rows="2" maxlength="600" placeholder="${esc(ph)}">${esc(b?.[k] || "")}</textarea></label>`;
    if (first) return `<div class="pip-card" data-pb-form><h3>Playbook · vs ${esc(opp)}</h3>
      <p>Write your plan first, before Pip shows anything else: how do you win this matchup?</p>${area("plan", "My plan", "Two or three sentences: what you score, what you deny, which units do it.")}
      <div class="tools"><button type="button" class="go sm" data-prep-plan>Save my plan</button><button type="button" class="lnk" data-prep-cancel>Cancel</button></div></div>`;
    const p = PF().byId(b.opponentId);
    return `<div class="pip-card" data-pb-form><h3>Playbook · vs ${esc(b.opponent)}</h3>
      <p><b>Your plan</b> · ${esc(b.plan)}</p>
      ${p ? `<p class="src">Now compare: it tries to ${esc(p.goals[0].toLowerCase())}; a likely reply: ${esc(p.replies[0].charAt(0).toLowerCase() + p.replies[0].slice(1))}. It punishes: ${esc(p.punishes.toLowerCase())}</p>` : ""}
      <div class="pip-fields"><fieldset><legend>${esc(f)}</legend>${area("firstOpen", "Opening", "Deployment and first moves")}${area("firstReply", "Their likely reply", "What they do next")}${area("firstRevise", "Then I", "The trigger and your change")}</fieldset>
      <fieldset><legend>${esc(s)}</legend>${area("secondOpen", "Opening", "Deployment and first moves")}${area("secondReply", "Their likely reply", "What they do next")}${area("secondRevise", "Then I", "The trigger and your change")}</fieldset></div>
      ${area("failure", "If the plan fails", "Which unit or score takes over")}${area("endgame", "Endgame task", "What you need on the board in the last round")}
      ${area("unverified", "Facts I have not checked", "Their wargear, a rule, a distance, the mission")}
      <label><input type="checkbox" data-pb="factsVerified"${b.factsVerified ? " checked" : ""}> I verified the facts and cleared any unchecked items above.</label>
      <label>Practice focus<select data-pb="focus"><option value="">Choose a skill</option>${SKILLS[c.game].map(k => `<option${b.focus === k ? " selected" : ""}>${esc(k)}</option>`).join("")}</select></label>
      <p class="src" data-pb-check>${esc(readiness(b))}</p>
      <div class="tools"><button type="button" class="go sm" data-prep-savepb>Save playbook</button><button type="button" class="lnk" data-prep-card="${esc(b.id)}">Battle card</button><button type="button" class="lnk" data-prep-cancel>Close</button></div><div data-pb-counterplay></div></div>`;
  }
  function playbooksHTML(c) {
    const list = R().playbooks(c.game);
    return `<div class="pip-card"><h3>My playbooks</h3>${list.length ? `<ul class="pip-plan-list">${list.map(b => {
      const m = missing(b), a = planArmy(b);
      const latest = a.versions?.[a.versions.length - 1]?.v;
      const who = a.missing ? "army no longer saved" : a.unrecorded ? "army not recorded" : esc(a.name || a.faction) + (a.pinV ? " v" + a.pinV : "") + (a.pinV && latest > a.pinV ? " · made for an older version (now v" + latest + ")" : "");
      return `<li><b>vs ${esc(b.opponent)}</b> <span class="src">${who} · ${m.length ? "Draft · missing " + esc(m.join(", ")) : "Ready"}</span>
        <span class="tools"><button type="button" class="lnk" data-prep-edit="${esc(b.id)}">Open</button><button type="button" class="lnk" data-prep-card="${esc(b.id)}">Battle card</button><button type="button" class="lnk" data-prep-delpb="${esc(b.id)}">Delete</button></span></li>`;
    }).join("")}</ul>` : `<p class="note">No playbooks yet. Choose an opponent above, or write one for your next opponent:</p>`}
      <div class="tools"><label>Opponent<input data-prep-custom maxlength="120" placeholder="Faction or player-free description"></label><button type="button" class="lnk" data-prep-customgo>New playbook</button></div></div>`;
  }
  // M5: link this playbook to the planned next game, or say which game it is linked to.
  function gameLink(b) {
    const S = R(), linked = S.gamesFor?.(b.id) || [], next = S.openGame?.(b.game);
    if (next?.playbookId === b.id) return `<p class="src" data-prep-gamelink>Linked to your next game on ${esc(next.date)}${next.opponent ? " into " + esc(next.opponent) : ""}. The table view shows this card.</p>`;
    const used = linked.length ? `Used in ${linked.length} game${linked.length === 1 ? "" : "s"}, latest ${esc(linked[0].date)}. ` : "";
    return next ? `<p class="src" data-prep-gamelink>${used}Your next game is on ${esc(next.date)}${next.opponent ? " into " + esc(next.opponent) : ""}${next.playbookId ? ", with another playbook" : ""}. <button type="button" class="lnk" data-prep-usegame="${esc(b.id)}">Use this playbook for it</button></p>`
      : `<p class="src" data-prep-gamelink>${used}Plan your next game in Today to take this card to the table.</p>`;
  }
  function cardHTML(b, army) {
    return `<div class="pip-card pip-battlecard" data-prep-cardview><h3>Battle card</h3><pre>${esc(cardText(b, army))}</pre>${gameLink(b)}
      <div class="tools"><button type="button" class="go sm" data-prep-brief>Rehearse a 60-second brief</button><button type="button" class="lnk" data-prep-savecard="${esc(b.id)}">Save as text</button><button type="button" class="lnk" data-prep-cancel>Close</button></div>
      <fieldset class="tools" data-prep-paper><legend>Print on one sheet</legend><label>Paper<select data-prep-size>${Object.entries(PAPER).map(([k, p]) => `<option value="${k}"${k === paper() ? " selected" : ""}>${p.label}</option>`).join("")}</select></label>
        <label class="chk"><input type="checkbox" data-prep-notes checked> Include my notes to self (facts not checked, practice focus)</label>
        <button type="button" class="go sm" data-prep-print="${esc(b.id)}">Print</button> <span class="src" role="status" data-prep-fit></span></fieldset>
      <p class="src" role="status" data-prep-msg></p></div>`;
  }
  // List lab (phase 2 R3): a labelled reference fight for Meganobz experiments,
  // from the tested delivery profiles (WHDelivery.nazFight), never from your pasted loadout.
  const NAZ = {title: "Nazdreg with three or five Meganobz", target: "Meganobz",
    hypothesis: "Five Meganobz with Nazdreg clear a durable target more often than three, enough to pay for the extra points and staging space.",
    context: "Same mission and opponent plan; count only games where the unit reached combat.",
    reversal: "If five fail to reach combat or the extra points cost a scoring unit in two of three games, go back to three."};
  function refFight() {
    const D = root.WHDelivery || (typeof module !== "undefined" && (() => { try { return require("./delivery.js"); } catch (_) { return null; } })());
    if (!D?.nazFight) return "";
    const pc = x => Math.round(x * 100) + "%";
    try {
      const rows = [["term", "Five Terminators"], ["wraith", "Six Wraiths with a Technomancer"]].map(([t, label]) => {
        const a = D.nazFight({fighters: 3, target: t}), b = D.nazFight({fighters: 5, target: t});
        return `<tr><th scope="row">${label}</th><td>${pc(a.wipe)} · ${a.damage.toFixed(1)} dmg</td><td>${pc(b.wipe)} · ${b.damage.toFixed(1)} dmg</td></tr>`;
      }).join("");
      return `<div class="pip-compare"><p><b>Reference fight on contact</b> · destroy chance and expected damage</p><div class="pip-compare-scroll"><table><thead><tr><th scope="col">Target</th><th scope="col">Nazdreg + 3</th><th scope="col">Nazdreg + 5</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="src">Reference profiles from the delivery tool (twin killsaws, Riled up, fights after charging). Contact chance is separate: check the charge you need in the delivery tool. Points come from the loaded rules export only.</p></div>`;
    } catch (_) { return ""; }
  }
  function fieldTests(x, groups) {
    const select = (r,key,label,options = ["yes","no"]) => `<label>${label}<select data-field="${key}"><option value="">Unknown</option>${options.map(v=>
      `<option value="${v}"${r[key] === v ? " selected" : ""}>${v}</option>`).join("")}</select></label>`;
    const count = (label,v) => `${label} ${v.yes} yes, ${v.no} no, ${v.unknown} unknown`;
    return groups.map(g=>`<h4>${g.side === "before" ? "Before" : "After"} · ${esc(g.name)} v${g.v}</h4>
      <p class="src">${g.rows.length} finished at the table · ${g.simulated} simulations excluded. Turn order · ${g.order.first} first, ${g.order.second} second, ${g.order.unknown} unknown.
      ${count("Reached combat",g.combat)} · ${count("Job done",g.job)} · ${count("Lost a scoring option",g.lost)}.</p>
      ${g.rows.map(r=>`<details data-field-game="${esc(r.id)}"><summary>${esc(r.date)} · ${esc(r.opponent || "Game")} · ${esc(r.order || "order unknown")}</summary>
        <div class="pip-fields">${select(r,"order","Turn order",["first","second"])}${select(r,"combat","Reached combat?")}${select(r,"job","Completed its job?")}${select(r,"lost","Lost a scoring option?")}
        <label>Which scorer or objective did you give up?<input data-field="note" maxlength="200" value="${esc(r.note)}"></label></div>
        <button class="lnk" type="button" data-field-save="${esc(x.id)}">Save table observations</button><p role="status"></p></details>`).join("")}`).join("");
  }
  function tracking(c, x) {
    const answers = R().attempts?.(c.game).filter(a => a.at >= x.created).length || 0;
    const T = R().experimentRecord?.(x.id);
    if (!T) {
      const games = R().games?.(c.game).filter(g => (g.created || 0) >= x.created).length || 0;
      return `<p class="src">Since this experiment started · ${games} game${games === 1 ? "" : "s"} logged · ${answers} practice answer${answers === 1 ? "" : "s"}. Add an observation after each game.</p>`;
    }
    // M10: games with this army since the experiment started, and with the new list itself when it is a saved version
    const t = r => `${r.n} finished game${r.n === 1 ? "" : "s"}${r.n ? " · " + r.win + "-" + r.loss + "-" + r.draw + " (win-loss-draw)" : ""}${r.played > r.n ? ` · ${r.played - r.n} played without a result` : ""}${r.scheduled ? ` · ${r.scheduled} still to play` : ""}`;
    return `${T.version != null ? `<p data-exp-games><b>With the new list (v${T.version})</b> · ${t(T.withList)}${T.withList.graded ? ` · goal rated in ${T.withList.graded}` : ""}.</p>` : `<p class="src">The new list is not a saved army version yet. Save it as your army to see the games played with it.</p>`}
      <p class="src">Wider context, not evidence for this change${T.army ? " · any " + esc(T.army.faction) + " list" : ""} since it started · ${t(T.since)} · ${answers} practice answer${answers === 1 ? "" : "s"}.</p>
      ${fieldTests(x,T.comparisons || [])}
      ${T.lessons.length ? `<p class="src">Lessons since: ${T.lessons.map(l => esc(l.date + ": " + l.lesson)).join(" · ")}</p>` : ""}
      <p class="src">${T.enough ? "Results are what happened in these games; turn order, opponents and dice differ from game to game." : "Too few finished games with the new list to tell whether the change helps (" + (T.withList?.n || 0) + " of at least " + T.need + "). Add an observation after each game."}</p>`;
  }
  function experimentsHTML(c) {
    const list = R().experiments(c.game), active = R().active(c.game);
    const before = (active?.versions?.find(v => v.v === active.current) || active?.versions?.at(-1))?.text || "", after = c.setup?.["l" + c.k] || "";
    return `<div class="pip-card"><h3>List experiments</h3>
      <p class="src">Test one change at a time. Write what should improve and what would make you change back. Pip shows every difference between the two lists, so changes outside the one you meant stay visible.</p>
      ${list.map(x => {
        const d = diff(x.before, x.after, x.target), outside = d.filter(z => !z.target);
        const tally = r => x.observations.filter(o => o.result === r).length;
        return `<details class="pip-exp"${ui.expOpen === x.id ? " open" : ""}><summary><b>${esc(x.title)}</b> <span class="src">${esc(x.status)} · ${x.observations.length} observation${x.observations.length === 1 ? "" : "s"}</span></summary>
          <p><b>Hypothesis</b> · ${esc(x.hypothesis)}</p>${x.context ? `<p><b>Context</b> · ${esc(x.context)}</p>` : ""}<p><b>Change back if</b> · ${esc(x.reversal || "not set")}</p>
          <p><b>Changes</b></p><ul>${d.map(z => `<li>${z.change === "added" ? "+" : "−"} ${esc(z.line)}${z.target ? "" : " <b>(outside the target)</b>"}</li>`).join("") || "<li>No differences</li>"}</ul>
          ${outside.length && x.target ? `<p class="src">${outside.length} change${outside.length === 1 ? " is" : "s are"} outside the target package.</p>` : ""}
          ${/meganobz/i.test(x.target + " " + x.title + " " + x.hypothesis) && c.game === "40k" ? refFight() : ""}
          ${tracking(c, x)}
          <p>Supports ${tally("supports")} · against ${tally("against")} · unclear ${tally("unclear")}</p>
          ${x.observations.length ? `<ul>${x.observations.map(o => `<li>${esc(o.result)} · ${esc(o.text)}</li>`).join("")}</ul>` : ""}
          <div class="pip-fields"><label>Observation<input data-exp-note="${esc(x.id)}" maxlength="400" placeholder="What happened in a game or a test"></label>
          <label>It<select data-exp-result="${esc(x.id)}"><option value="supports">supports the change</option><option value="against">counts against it</option><option value="unclear">is unclear</option></select></label></div>
          <div class="tools"><button type="button" class="lnk" data-exp-observe="${esc(x.id)}">Add observation</button>
          <label>Status<select data-exp-status="${esc(x.id)}">${["open", "kept", "reverted"].map(s => `<option${s === x.status ? " selected" : ""}>${s}</option>`).join("")}</select></label>
          <button type="button" class="lnk" data-exp-del="${esc(x.id)}">Delete</button></div></details>`;
      }).join("")}
      <details class="pip-exp-new"><summary>New experiment</summary>
        ${c.game === "40k" ? '<div class="tools"><button type="button" class="lnk" data-exp-template="nazdreg">Start from the Nazdreg question (three or five Meganobz)</button></div>' : ""}
        <div class="pip-fields"><label>Title<input data-exp="title" maxlength="120"></label><label>Target package<input data-exp="target" maxlength="400" placeholder="Units you mean to change, comma separated"></label></div>
        <label>Hypothesis<input data-exp="hypothesis" maxlength="400" placeholder="This change should …"></label>
        <label>Fixed context<input data-exp="context" maxlength="300" placeholder="Opponent plan, mission, first or second"></label>
        <label>Change back if<input data-exp="reversal" maxlength="300" placeholder="The result that would make you revert"></label>
        <div class="pip-fields"><label>Before (your saved army)<textarea data-exp="before" rows="5">${esc(before)}</textarea></label><label>After (the list in setup)<textarea data-exp="after" rows="5">${esc(after)}</textarea></label></div>
        <div class="tools"><button type="button" class="go sm" data-exp-save>Save experiment</button></div><p class="src" role="status" data-exp-msg></p></details></div>`;
  }

  function render(el, c, h = {}) {
    if (!el) return;
    if (!R() || !PF()) { el.innerHTML = '<p class="note">The coaching record did not load.</p>'; return; }
    if (c.benchmark) { el.innerHTML = '<p class="src">Personal plans are off in benchmark mode.</p>'; return; }
    if (ui.game !== c.game) { ui.open = null; ui.expOpen = null; clearInterval(ui.timer); ui.timer = null; ui.game = c.game; ui.session = null; ui.rematches = false; }
    const draw = () => {
      let top = "";
      if (ui.open?.kind === "session") top = '<div data-prep-sessionhost></div>';
      else if (ui.open?.kind === "form") top = playbookForm(c, ui.open.b, ui.open.opp);
      else if (ui.open?.kind === "card") { const b = R().playbooks(c.game).find(x => x.id === ui.open.id); if (b) top = cardHTML(b, planArmy(b)); }
      el.innerHTML = `<div class="pip-prep">${top}${portfolioHTML(c)}${playbooksHTML(c)}${experimentsHTML(c)}</div>`;
      el.querySelector("[data-pb-form] textarea, [data-prep-cardview] button")?.focus({preventScroll: true});
      if (ui.open?.kind === "card") checkFit();
      const gl = el.querySelector("[data-gauntlet]");
      if (gl && root.WHGauntlet && typeof gauntletCtx === "function") {
        root.WHGauntlet.mount(gl, gauntletCtx(h), c.opp === "a" ? "b" : "a");
        gl.parentNode.addEventListener("toggle", () => { ui.gauntlet = gl.parentNode.open; });
      } else gl?.parentNode.remove();
      const sh = el.querySelector("[data-prep-sessionhost]");
      if (sh && root.WHPrepSession) mountSession(sh);
      const pb = ui.open?.kind === "form" && ui.open.b?.id ? ui.open.b : null, host = el.querySelector("[data-pb-counterplay]");
      if (pb && host && root.WHCounterplay) root.WHCounterplay.mount(host, {key: "playbook:" + pb.id, game: c.game, label: "Playbook vs " + pb.opponent, skill: pb.focus,
        hints: {goal: pb.plan, reply: pb.firstReply || pb.secondReply, failure: pb.failure, assumption: pb.unverified}});
    };
    // Prep session (phase 2 R3): a guided flow that ends in a playbook and its battle card.
    function mountSession(host) {
      const P = root.WHPractice, items = P?.cases ? P.cases(c) : [];
      const seen = new Set((P?.history ? P.history(c.game) : []).map(r => r.id));
      ui.session = root.WHPrepSession.mount(host, {game: c.game, branches: BRANCH[c.game], opponents: R().opponents?.(c.game) || [], items, seen, canLoad: !!h.loadArmy}, {
        save(d) {
          const saved = R().savePlaybook(root.WHPrepSession.toPlaybook(d, c.game, c.army));
          if (!saved) return null;
          ui.session = null; ui.open = {kind: "card", id: saved.id}; draw();
          return saved.id;
        },
        async load(id) {
          const o = R().opponents?.(c.game).find(x => x.id === id), p = PF().byId(id);
          if (o || p) await h.loadArmy?.(c.opp, o ? PF().savedArmy(o) : PF().asArmy(p, c.game));
        },
        practise(id) { h.start?.(id); },
        close() { ui.session = null; ui.open = null; draw(); }
      }, ui.session || undefined);
    }
    const read = () => Object.fromEntries([...el.querySelectorAll("[data-pb]")].map(x => [x.dataset.pb, x.type === "checkbox" ? x.checked : x.value]));
    // Lay the open card out for the chosen paper and say whether it fits. The words are never cut.
    function fit() {
      const box = el.querySelector("[data-prep-paper]"), b = R().playbooks(c.game).find(x => x.id === ui.open?.id); if (!box || !b) return null;
      const size = box.querySelector("[data-prep-size]").value, x = layCard(printCard(b, planArmy(b), {notes: box.querySelector("[data-prep-notes]").checked, day: new Date().toISOString().slice(0, 10)}), size);
      box.querySelector("[data-prep-fit]").textContent = x.pages === 1 ? `Fits one ${PAPER[size].label} page.` : `Too long for one ${PAPER[size].label} page: it takes ${x.pages}. Shorten the plan${box.querySelector("[data-prep-notes]").checked ? " or leave out your notes" : ""}.`;
      return x;
    }
    const checkFit = () => { const x = fit(); if (x) x.el.remove(); };
    el.oninput = e => {
      const check = el.querySelector("[data-pb-check]");
      if (!check || !e.target.matches("[data-pb]")) return;
      if (e.target.dataset.pb === "unverified") el.querySelector('[data-pb="factsVerified"]').checked = false;
      check.textContent = readiness({...ui.open.b, ...read()});
    };
    const stopTimer = () => { clearInterval(ui.timer); ui.timer = null; };
    el.onclick = async e => {
      const b = e.target.closest("button"); if (!b || !el.contains(b)) return;
      const d = b.dataset;
      if (d.fieldSave) {
        const box = b.closest("[data-field-game]");
        const facts = Object.fromEntries([...box.querySelectorAll("[data-field]")].map(f=>[f.dataset.field,f.value]));
        if (R().saveFieldTest(d.fieldSave,box.dataset.fieldGame,facts)) { ui.expOpen=d.fieldSave; draw(); }
        else box.querySelector("[role=status]").textContent = "Check the game result and linked version before saving.";
        return;
      }
      if (d.oppSave !== undefined) {
        const s = c.setup, k = c.opp;
        const o = R().saveOpponent({game: c.game, name: el.querySelector("[data-opp-name]").value, faction: s["f"+k], text: s["l"+k], detachments: s["d"+k]});
        if (o) { ui.rematches = true; draw(); }
        el.querySelector("[data-opp-msg]").textContent = o ? "Saved · " + PF().label(o) : "Enter a nickname and a roster up to 20,000 characters. You can keep 100 opposing lists.";
        return;
      }
      if (d.oppLoad || d.oppPrep) {
        const o = R().opponents(c.game).find(x => x.id === (d.oppLoad || d.oppPrep));
        if (!o) return;
        if (d.oppPrep) {
          ui.open = {kind: "session"}; ui.session = {i: 0, d: {opponentVersion: o.id, opponentLabel: PF().label(o)}};
          draw(); el.querySelector("[data-ps]")?.focus();
        } else await h.loadArmy?.(c.opp, PF().savedArmy(o));
        return;
      }
      if (d.prepSession !== undefined) { ui.open = {kind: "session"}; ui.session = null; draw(); return; }
      if (d.prepPlay) { const p = PF().byId(d.prepPlay); ui.open = {kind: "form", b: {opponentId: p.id}, opp: p.plan + " · " + p.faction}; draw(); }
      else if (d.prepCustomgo !== undefined) { const v = el.querySelector("[data-prep-custom]").value.trim(); if (v) { ui.open = {kind: "form", b: null, opp: v}; draw(); } }
      else if (d.prepLoad) { const p = PF().byId(d.prepLoad); await h.loadArmy?.(c.opp, PF().asArmy(p, c.game)); }
      else if (d.prepPlan !== undefined) {
        const x = read(); if (!x.plan.trim()) return;
        const saved = R().savePlaybook({game: c.game, opponent: ui.open.opp, opponentId: ui.open.b?.opponentId || "", plan: x.plan, army: c.army});
        if (saved) { ui.open = {kind: "form", b: saved}; draw(); }
      } else if (d.prepSavepb !== undefined) {
        const saved = R().savePlaybook({...ui.open.b, ...read(), game: c.game});
        if (saved) { ui.open = {kind: "form", b: saved}; draw(); el.querySelector("[data-pb-check]").textContent = "Saved. " + el.querySelector("[data-pb-check]").textContent; }
      } else if (d.prepEdit) { ui.open = {kind: "form", b: R().playbooks(c.game).find(x => x.id === d.prepEdit)}; draw(); }
      else if (d.prepDelpb) { R().removePlaybook(d.prepDelpb); if (ui.open?.b?.id === d.prepDelpb || ui.open?.id === d.prepDelpb) ui.open = null; draw(); }
      else if (d.prepCard) { if (ui.open?.kind === "form" && ui.open.b?.id === d.prepCard) R().savePlaybook({...ui.open.b, ...read(), game: c.game}); ui.open = {kind: "card", id: d.prepCard}; stopTimer(); draw(); }
      else if (d.prepUsegame) {
        const next = R().openGame?.(c.game), g = next && R().linkPlaybook(next.id, d.prepUsegame);
        draw();
        const msg = el.querySelector("[data-prep-msg]");
        if (msg) msg.textContent = g ? "Linked to your game on " + g.date + "." : "This playbook is for a different army than the one that game started with. Nothing was changed.";
      }
      else if (d.prepCancel !== undefined) { ui.open = null; stopTimer(); draw(); }
      else if (d.prepSavecard) { const pb = R().playbooks(c.game).find(x => x.id === d.prepSavecard); await save(cardText(pb, planArmy(pb)), "pip-battle-card-" + new Date().toISOString().slice(0, 10) + ".txt", el.querySelector("[data-prep-msg]")); }
      else if (d.prepPrint !== undefined) { try { const x = fit(); if (x) printIt(x.el); } catch (_) { el.querySelector("[data-prep-msg]").textContent = "Printing is blocked here. Save as text instead."; } }
      else if (d.prepBrief !== undefined) {
        // WC-047: a timed pregame brief. Say the card aloud; the clock only paces you.
        const msg = el.querySelector("[data-prep-msg]"); stopTimer(); ui.left = 60;
        msg.textContent = "Brief your plan aloud: 60 seconds left.";
        ui.timer = setInterval(() => {
          ui.left -= 1;
          if (ui.left > 0) { if (ui.left % 10 === 0) msg.textContent = ui.left + " seconds left."; return; }
          stopTimer(); msg.textContent = "Time. Did you cover the plan, both branches, the failure plan and what you have not checked?";
        }, 1000);
      }
      else if (d.expTemplate) {
        for (const [k, v] of Object.entries(NAZ)) { const f = el.querySelector('[data-exp="' + k + '"]'); if (f) f.value = v; }
        el.querySelector("[data-exp-msg]").textContent = "Filled in. Put your three-Meganobz list in Before and your five-Meganobz list in After, then save.";
      }
      else if (d.expSave !== undefined) {
        const v = k => el.querySelector('[data-exp="' + k + '"]').value;
        const x = R().saveExperiment({game: c.game, faction: c.ownName, detachments: c.setup?.["d" + c.k] || "", title: v("title"), target: v("target"), hypothesis: v("hypothesis"), context: v("context"), reversal: v("reversal"), before: v("before"), after: v("after")});
        if (x) draw(); else el.querySelector("[data-exp-msg]").textContent = "Add a hypothesis and both lists.";
      } else if (d.expObserve) {
        const t = el.querySelector('[data-exp-note="' + d.expObserve + '"]').value, r = el.querySelector('[data-exp-result="' + d.expObserve + '"]').value;
        if (R().observe(d.expObserve, t, r)) { ui.expOpen = d.expObserve; draw(); }
      } else if (d.expDel) { R().removeExperiment(d.expDel); draw(); }
    };
    el.onchange = e => {
      if (e.target.closest("[data-prep-paper]")) { if (e.target.dataset.prepSize !== undefined) try { root.localStorage.setItem("wh-card-paper", e.target.value); } catch (_) {} checkFit(); return; }
      const s = e.target.closest("[data-exp-status]");
      if (s) { const x = R().experiments(c.game).find(y => y.id === s.dataset.expStatus); if (x) { R().saveExperiment({...x, status: s.value}); ui.expOpen = x.id; draw(); } }
    };
    draw();
  }
  const api = {render, missing, readiness, diff, cardText, printCard, planArmy, refFight, BRANCH, NAZ};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHPrep = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
