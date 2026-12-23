/* Navigation by activity (phase 2 R5, review item 14). Five links lead: Today,
 * My armies, Prepare, Practice and Review. Each opens a Train with Pip mode on
 * the Matchup page. The ten research sections move under "More"; every old #
 * link keeps working because the section links and their hashes are unchanged.
 * Also adds the version line (app build and rules export dates) to the bar and
 * the #table tabletop view (web/tabletop.js). Exposes WHNav. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const ACTIVITIES = [
    ["today", "Today", "today"], ["armies", "My armies", "learn"], ["prepare", "Prepare", "plans"],
    ["practice", "Practice", "practice"], ["review", "Review", "review"]
  ];
  const HASHES = new Set([...ACTIVITIES.map(a => a[0]), "matchup", "table"]);
  // Prepare owns both the plan library and the opening for the loaded lists.
  const activity = hash => hash === "#matchup" ? ["prepare", "Prepare", "prepare"] : ACTIVITIES.find(a => "#" + a[0] === hash) || null;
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
    for (const a of old) more.querySelector(".nav-more-list").append(a);
    for (const [id, label] of ACTIVITIES) {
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
    // Choosing a section, Close, a tap outside the list or Escape closes the menu.
    more.addEventListener("click", e => {
      if (e.target.closest("a") || e.target === close) { more.open = false; return; }
      if (more.open && !e.target.closest(".nav-more-list, summary")) { e.preventDefault(); more.open = false; }
    });
    doc.addEventListener("click", e => { if (more.open && !more.contains(e.target)) more.open = false; });
    doc.addEventListener("keydown", e => { if (e.key === "Escape" && more.open) { more.open = false; more.querySelector("summary").focus(); } });
    return true;
  }
  function mark(nav, hash) {
    if (!nav) return;
    const act = activity(hash);
    for (const a of nav.querySelectorAll("a")) {
      const selected = act ? a.dataset.activity === act[0] : "#" + a.dataset.view === (hash || "#predict");
      if (selected) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    }
    nav.querySelector(".nav-more")?.classList.toggle("nav-more-current", !!nav.querySelector('.nav-more a[aria-current="page"]'));
  }
  function select(mode, replace = false) {
    const hash = mode === "prepare" ? "#matchup" : "#" + (ACTIVITIES.find(a => a[2] === mode)?.[0] || "predict");
    if (root.location.hash !== hash) root.history[replace ? "replaceState" : "pushState"](null, "", hash);
    mark(root.document.querySelector('nav[aria-label="Sections"]'), hash);
  }
  // Open the Pip mode for an activity hash once the page is ready.
  function open(hash, tries = 40) {
    const act = activity(hash), L = root.WHLearning, start = root.document?.getElementById("pip-start");
    if (!act || root.location.hash !== hash) return;
    if (!L?.open || !start || start.hidden) { if (tries > 0) setTimeout(() => open(hash, tries - 1), 250); return; }
    L.open(act[2], hash);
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
      mark(nav, root.location.hash);
      const hash = root.location.hash;
      if (activity(hash)) setTimeout(() => open(hash), 0);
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
  const api = {ACTIVITIES, HASHES, activity, versionText, build, mark, select, init, reopen};
  if (node) module.exports = api;
  else {
    root.WHNav = api;
    if (root.document?.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init); else init();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
