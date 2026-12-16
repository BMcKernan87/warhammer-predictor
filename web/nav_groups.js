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
  const HASHES = new Set([...ACTIVITIES.map(a => a[0]), "table"]);
  const activity = hash => ACTIVITIES.find(a => "#" + a[0] === hash) || null;
  function versionText(release, idx) {
    const app = release?.commit ? "App " + release.commit.slice(0, 7) + (release.dirty ? " (dirty)" : "") : "App build unverified";
    const date = g => String(idx?.[g]?.last_update || "unknown").slice(0, 10);
    const aos = date("aos"), stale = idx?.aos && aos !== "unknown" && aos < "2026-12-16" ? " (before Dec 2026 Battlescroll)" : "";
    return app + " · rules 40K " + date("40k") + " · AoS " + aos + stale;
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
    // Choosing a section closes the menu.
    more.addEventListener("click", e => { if (e.target.closest("a")) more.open = false; });
    return true;
  }
  function mark(nav, hash) {
    for (const a of nav.querySelectorAll("[data-activity]")) {
      if ("#" + a.dataset.activity === hash) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    }
    const inMore = [...nav.querySelectorAll(".nav-more a")].some(a => a.getAttribute("aria-current") === "page" && !activity(hash));
    nav.querySelector(".nav-more")?.classList.toggle("nav-more-current", inMore);
  }
  // Open the Pip mode for an activity hash once the page is ready.
  function open(hash, tries = 40) {
    const act = activity(hash), L = root.WHLearning, start = root.document?.getElementById("pip-start");
    if (!act) return;
    if (!L?.open || !start || start.hidden) { if (tries > 0) setTimeout(() => open(hash, tries - 1), 250); return; }
    Promise.resolve(L.open(act[2])).then(() => {
      if (act[0] !== "review") return;
      const h = [...root.document.querySelectorAll(".pip-today h3")].find(x => /After a game/.test(x.textContent));
      const card = h?.closest(".pip-card");
      if (card) { card.tabIndex = -1; card.focus({preventScroll: true}); card.scrollIntoView?.({block: "start"}); }
    });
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
  const api = {ACTIVITIES, HASHES, activity, versionText, build, mark, init};
  if (node) module.exports = api;
  else {
    root.WHNav = api;
    if (root.document?.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init); else init();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
