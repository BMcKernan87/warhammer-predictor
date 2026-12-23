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
    ["practice", "Practice", "practice"], ["review", "Review", "today"]
  ];
  // The matchup plan has its own address under the Prepare tab.
  const INNER = [["matchup", "Matchup plan", "prepare", "prepare"]];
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
    const act = activity(hash), tab = act && (act[3] || act[0]);
    for (const a of nav.querySelectorAll("[data-activity]")) {
      if (a.dataset.activity === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    }
    const inMore = [...nav.querySelectorAll(".nav-more a")].some(a => a.getAttribute("aria-current") === "page" && !activity(hash));
    nav.querySelector(".nav-more")?.classList.toggle("nav-more-current", inMore);
  }
  // Open the Pip mode for an activity hash once the page is ready.
  function open(hash, tries = 40) {
    const act = activity(hash), L = root.WHLearning, start = root.document?.getElementById("pip-start");
    if (!act) return;
    if (!L?.open || !start || start.hidden) { if (tries > 0) setTimeout(() => open(hash, tries - 1), 250); return; }
    if (L.arrived?.(hash)) return; // the page is already there: a button on it set this address
    Promise.resolve(L.open(act[2])).then(() => {
      if (act[0] !== "review") return;
      const h = [...root.document.querySelectorAll(".pip-today h3")].find(x => /After a game/.test(x.textContent));
      const card = h?.closest(".pip-card");
      if (card) { card.tabIndex = -1; card.focus({preventScroll: true}); card.scrollIntoView?.({block: "start"}); }
    });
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
      if (activity(root.location.hash)) setTimeout(() => open(root.location.hash), 0);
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
  const api = {ACTIVITIES, HASHES, activity, versionText, build, mark, init, reopen};
  if (node) module.exports = api;
  else {
    root.WHNav = api;
    if (root.document?.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init); else init();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
