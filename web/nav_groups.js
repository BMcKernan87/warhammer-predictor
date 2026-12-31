/* Navigation by activity (phase 2 R5, review item 14; one menu since 2026-12-25).
 * Six links lead: Today, My armies, Prepare, Table, Practice and Review. More holds
 * Tactics, List creator, Paint, Research and Evidence. Sections that belong together share a
 * row of links under the menu (SUB), and every old # link keeps working.
 * Also adds the version line (app build and rules export dates) to the bar and
 * the #table tabletop view (web/tabletop.js). Exposes WHNav. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const ACTIVITIES = [
    ["today", "Today", "today"], ["armies", "My armies", "learn"], ["prepare", "Prepare", "plans"],
    ["practice", "Practice", "practice"], ["review", "Review", "review"]
  ];
  // The matchup plan has its own address under the Prepare tab.
  const INNER = [["matchup", "Matchup plan", "prepare", "prepare"]];
  const TABLE = ["table", "Table"];
  // What More shows, and the row of sections under each link. The first hash of a row is where its link leads.
  const MORE = {tactics: "Tactics", lists: "List creator", paint: "Paint", scouting: "Research", method: "Evidence"};
  const SUB = {
    prepare: [["prepare", "Opponents"], ["predict", "Lists and analysis"], ["matchup", "Plan"]],
    table: [["table", "At the table"], ["reminders", "Reminders"]],
    review: [["review", "My games"], ["games", "Game records"]],
    scouting: [["scouting", "Scouting"], ["factions", "Factions"], ["detachments", "Detachments"], ["units", "Units"]],
    method: [["method", "How accurate"], ["ledger", "Ledger"]]
  };
  // The menu link a hash belongs to; the opening page is the lists under Prepare.
  function home(hash) {
    const id = String(hash || "#predict").slice(1);
    return Object.keys(SUB).find(k => SUB[k].some(([h]) => h === id)) || id;
  }
  const HASHES = new Set([...ACTIVITIES, ...INNER].map(a => a[0]).concat("table"));
  const activity = hash => [...ACTIVITIES, ...INNER].find(a => "#" + a[0] === hash) || null;
  function versionText(release, idx) {
    const app = release?.commit ? "App " + release.commit.slice(0, 7) + (release.dirty ? " (dirty)" : "") : "App build unverified";
    const date = g => String(idx?.[g]?.last_update || "unknown").slice(0, 10);
    return app + " · rules 40K " + date("40k") + " · AoS " + date("aos");
  }
  // Rearrange an existing <nav>: activity links first, the old links inside "More".
  function build(nav, doc) {
    if (!nav || nav.querySelector("[data-activity]")) return false;
    const old = [...nav.querySelectorAll("a[data-view]")];
    const more = doc.createElement("details");
    more.className = "nav-more";
    more.innerHTML = '<summary>More</summary><div class="nav-more-list"></div>';
    for (const a of old) {
      const label = MORE[a.dataset.view];
      if (label) { a.textContent = label; more.querySelector(".nav-more-list").append(a); } else a.remove();
    }
    for (const [id, label] of [...ACTIVITIES.slice(0, 3), TABLE, ...ACTIVITIES.slice(3)]) {
      const a = doc.createElement("a");
      a.href = "#" + id; a.dataset.activity = id; a.textContent = label;
      nav.append(a);
    }
    nav.append(more);
    const ver = doc.createElement("span");
    ver.className = "nav-version src"; ver.dataset.navVersion = "";
    nav.append(ver);
    // On phones the list opens as a sheet over a dimmed page; a Close button ends it.
    const close = doc.createElement("button");
    close.type = "button"; close.className = "nav-more-close"; close.textContent = "Close";
    more.querySelector(".nav-more-list").append(close);
    const list = more.querySelector(".nav-more-list"), summary = more.querySelector("summary");
    // On a phone the list is a sheet over the page, so the keyboard stays in it (burndown 146). On a wide screen it is a plain menu.
    const sheet = () => !!doc.defaultView?.matchMedia?.("(max-width:700px)").matches;
    const stops = () => [...list.querySelectorAll("a[href],button")].filter(x => !x.hidden);
    const shut = back => { more.open = false; if (back) summary.focus(); };
    more.addEventListener("toggle", () => { if (more.open && sheet() && !list.contains(doc.activeElement)) (list.querySelector('a[aria-current="page"]') || stops()[0])?.focus(); });
    // Choosing a section, Close, a tap outside the list or Escape closes the menu.
    more.addEventListener("click", e => {
      const a = e.target.closest("a");
      if (a) { const phone = sheet(); shut(false); 
        if (phone) { const w = doc.defaultView, go = () => w.setTimeout(() => focusSection(doc, a.dataset.view), 0);
          if (a.getAttribute("href") === w.location.hash) go(); else w.addEventListener("hashchange", go, {once: true}); }
        return; }
      if (e.target === close) { shut(true); return; }
      if (more.open && !e.target.closest(".nav-more-list, summary")) { e.preventDefault(); shut(sheet()); }
    });
    doc.addEventListener("click", e => { if (more.open && !more.contains(e.target)) shut(false); });
    doc.addEventListener("keydown", e => {
      if (!more.open) return;
      if (e.key === "Escape") { shut(true); return; }
      if (e.key !== "Tab" || !sheet()) return;
      const all = stops(), at = all.indexOf(doc.activeElement), next = e.shiftKey ? at <= 0 ? all.length - 1 : -1 : at < 0 || at === all.length - 1 ? 0 : -1;
      if (next >= 0) { e.preventDefault(); all[next].focus(); }
    });
    return true;
  }
  // Put the reader where the link led: the section's heading, or the section itself.
  function focusSection(doc, view) {
    const s = doc.getElementById("v-" + view); if (!s) return;
    const h = s.querySelector("h2,h1,h3") || s; if (!h.hasAttribute("tabindex")) h.tabIndex = -1;
    h.focus({preventScroll: true}); s.scrollIntoView?.({block: "start"});
  }
  function mark(nav, hash) {
    const tab = home(hash), doc = nav.ownerDocument;
    for (const a of nav.querySelectorAll("a")) {
      if ((a.dataset.activity || a.dataset.view) === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    }
    nav.querySelector(".nav-more")?.classList.toggle("nav-more-current", !!nav.querySelector('.nav-more a[aria-current="page"]'));
    const row = doc.getElementById("nav-sub"), id = String(hash || "#predict").slice(1); if (!row) return;
    const links = SUB[tab] || [];
    row.hidden = !links.length;
    row.replaceChildren(...links.map(([h, label]) => {
      const a = doc.createElement("a"); a.href = "#" + h; a.textContent = label;
      if (h === id) a.setAttribute("aria-current", "page");
      return a;
    }));
  }
  /* Open the Pip mode for an activity hash once the page is ready. Only the latest request waits: moving on, or coming back
   * before the page is ready, drops the earlier ones (burndown 147). */
  let latest = 0;
  function open(hash, tries = 240, mine = ++latest) {
    if (mine !== latest || root.location.hash !== hash) return;
    const act = activity(hash), L = root.WHLearning, start = root.document?.getElementById("pip-start");
    if (!act) return;
    if (!L?.open || !start || start.hidden) { if (tries > 0) setTimeout(() => open(hash, tries - 1, mine), 250); return; }
    if (L.arrived?.(hash)) return; // the page is already there: a button on it set this address
    L.open(act[2]);
  }
  // Same hash, new content: a tap on the link you are already on, or a game switch, fires no hashchange.
  function reopen() {
    const hash = root.location.hash;
    if (activity(hash)) open(hash);
    root.WHTabletop?.route?.(hash);
  }
  function init() {
    const doc = root.document, nav = doc?.querySelector('nav[aria-label="Sections"]');
    if (!nav) return;
    build(nav, doc);
    const onHash = () => {
      const hash = root.location.hash, mine = ++latest;
      mark(nav, hash);
      if (activity(hash)) setTimeout(() => open(hash, 240, mine), 0);
      root.WHTabletop?.route?.(root.location.hash);
    };
    root.addEventListener("hashchange", onHash);
    nav.addEventListener("click", e => {
      const a = e.target.closest?.("[data-activity]");
      if (a && a.getAttribute("href") === root.location.hash) { e.preventDefault(); reopen(); }
    });
    onHash();
    let n = 0;
    const ver = () => {
      const rel = typeof RELEASE !== "undefined" ? RELEASE : root.RELEASE, idx = typeof IDX !== "undefined" ? IDX : root.IDX;
      const el = nav.querySelector("[data-nav-version]");
      if (el) el.textContent = versionText(rel, idx);
      if ((!idx || !rel) && n++ < 40) setTimeout(ver, 500);
    };
    ver();
  }
  const api = {ACTIVITIES, MORE, SUB, HASHES, activity, home, versionText, build, mark, init, reopen};
  if (node) module.exports = api;
  else {
    root.WHNav = api;
    if (root.document?.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init); else init();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
