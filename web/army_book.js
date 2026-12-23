/* Army book: the army's coaching themes, each group's job and the lessons that use it,
 * and your own note on each unit. Jobs come from the matched list (the same as Learn my
 * army). Themes are Pip's coaching judgment and are labelled as such. Notes are kept in
 * the coaching record by army and unit name, so editing the list never removes them.
 * Exposes WHArmyBook. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const THEMES = {
    "necrons": ["Keep scoring access while your durable units trade.", "Avoid sending every expensive piece into the same fight.",
      "Know your Reanimation numbers before choosing where the Reanimator goes."],
    "orks": ["Deliver pressure when it changes control, not just when it is possible.", "Keep independent scorers staffed while the hammer commits.",
      "Compare package sizes, such as Nazdreg with three or five Meganobz, across the whole list."],
    "orruk warclans": ["Stage pressure so turn order doesn't decide the game.", "Commit when the reward beats the punishment if it fails.",
      "Keep a second line behind the hammer."],
    "soulblight gravelords": ["Pair fast threats with screens.", "Keep support Heroes near what they support.",
      "Spread scoring so one fight doesn't decide the round."]
  };
  const GENERIC = ["Give every unit a job before deployment.", "Name a backup for each scoring job.", "Know which unit you can't afford to lose."];
  // Which practice skills a group's name or traits point to. Shown as lessons, not as claims about the unit.
  function lessons(u, game, faction) {
    const n = String(u.name || ""), tags = u.tags || [], out = new Set(), aos = game === "aos";
    if (!aos && /necrons/i.test(faction) && /Wraith|Immortal|Warrior|Reanimator|Technomancer/i.test(n)) out.add("Resources");
    if (/Meganobz|Nazdreg|Skorpekh|Gore.?gruntas|Blood Knights|Kragnos|Vargheist|Ophydian|Nightbringer|Stormboyz/i.test(n)) out.add(aos ? "Trading" : "Delivery");
    if (/Gretchin|Hobgrot|Skeletons|Boyz|Immortals|Warriors|Ardboyz|Dire Wolves|Fell Bats|Boltboyz/i.test(n) || tags.includes("holder") || tags.includes("screen")) out.add("Roles");
    if (aos && /Weirdnob|Swampcalla|Vampire Lord|Necromancer|Shaman|Vhordrai/i.test(n)) out.add("Magic");
    if (!aos && /Weirdboy|Technomancer|Warboss|Nazdreg|Imotekh|Hexmark|Character/i.test(n)) out.add("Precision");
    if (!aos && (u.deepStrike || /Stormboyz|Deathmarks|Deep Strike/i.test(n))) out.add("Reserves");
    if (aos && ((u.move ?? 0) >= 10 || /Blood Knights|Gore.?gruntas|Dire Wolves|Fell Bats|Kragnos/i.test(n))) out.add("Deployment");
    if (!aos && /Gretchin|Boyz|Immortals|Warriors/i.test(n)) out.add("Battle-shock");
    return [...out];
  }
  function render(el, c, h = {}) {
    if (!el) return;
    if (c.benchmark) { el.innerHTML = ""; return; }
    const R = root.WHRecord, P = root.WHPractice || (node && require("./practice.js"));
    const job = root.WHLearning?.job || h.job || (() => "");
    const items = P?.cases(c) || [];
    const faction = c.ownName || "";
    const themes = THEMES[faction.toLowerCase()] || GENERIC;
    function pick(skill, name) {
      const pool = items.filter(q => !q.focus && q.skill === skill);
      const matches = pool.filter(q => q.groupNames?.includes(name));
      const candidates = matches.length ? matches : pool;
      const q = candidates.find(q => !R?.seen?.(q)) || candidates[0];
      return q && {q, general: !matches.length};
    }
    const rows = (c.own || []).map((u, i) => {
      const copies = c.own.filter(x => x.name === u.name);
      const name = copies.length > 1 ? u.name + " #" + (copies.indexOf(u) + 1) : u.name;
      const ls = lessons(u, c.game, faction).map(s => pick(s, name)).filter(Boolean).sort((a,b) => a.general - b.general);
      const note = R?.note?.(c.game, faction, u.name) || "";
      return `<div class="pip-card"><b>${esc(name)}</b>${u.points != null ? " · " + esc(u.points) + " pts" : ""}
        <div class="src">${esc(job(u))} · ${c.game === "aos" ? "Control" : "OC"} ${esc(u.oc ?? "?")} · Move ${esc(u.move ?? "?")}″</div>
        ${ls.length ? `<div class="tools">${ls.map(({q,general}) => `<button type="button" class="lnk" data-book-start="${esc(q.id)}">${general ? "General exercise · " : ""}Practise ${esc(q.skill)}</button>`).join("")}</div>` : ""}
        ${R ? `<label>My note<textarea rows="2" maxlength="600" data-book-note="${i}" placeholder="Its job in my plan, what exposes it, who replaces it">${esc(note)}</textarea></label>` : ""}
      </div>`;
    }).join("");
    el.innerHTML = `<h3>${esc(faction)} army book</h3>
      <p class="src">Jobs come from your matched list, the same as below. The themes are Pip's coaching judgment, not rules. Notes are yours and stay when you edit the list.</p>
      <ul class="plan">${themes.map(t => `<li>${esc(t)}</li>`).join("")}</ul>
      <div class="pip-grid pip-book">${rows}</div>
      <p class="src" data-book-msg role="status"></p>`;
    el.onclick = e => {
      const b = e.target.closest("[data-book-start]");
      if (b) { e.stopPropagation(); h.start?.(b.dataset.bookStart); }
    };
    el.onchange = e => {
      const t = e.target;
      if (t.dataset.bookNote === undefined) return;
      e.stopPropagation();
      const u = c.own[+t.dataset.bookNote];
      if (u && R?.setNote(c.game, faction, u.name, t.value)) el.querySelector("[data-book-msg]").textContent = "Note saved for " + u.name + ". " + R.savedLabel() + ".";
    };
  }
  const api = {render, lessons, THEMES};
  if (node) module.exports = api;
  else root.WHArmyBook = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
