/* Shorter Matchup page on a phone (22 December list, item 4). On screens up to
 * 700px each army closes to one line once its list has been read (points,
 * groups, things to check) with an Edit button, and the list-composition tables
 * start closed. Pip's answer sits above the setup at every width. A line that
 * needs attention is counted in the closed heading, never hidden silently.
 * Exposes WHCompact. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const NARROW = "(max-width:700px)";
  const chosen = {a: null, b: null}; // the person's own open/close choice for this list
  const last = {a: "", b: ""};
  function heading(info) {
    if (!info || !info.n) return "No units read yet";
    const w = (info.warnings || []).length;
    return [info.type, info.ptLabel, info.n + " group" + (info.n === 1 ? "" : "s"), w ? w + " to check" : ""].filter(Boolean).join(" · ");
  }
  // Closed when a list has been read, unless the person opened it or is typing in it.
  const closed = (info, choice, typing) => choice != null ? choice : !!(info && info.n) && !typing;
  function card(side) { return root.document?.querySelector(".side." + side) || null; }
  function set(side, info) {
    const el = card(side); if (!el) return;
    let head = el.querySelector(".side-head");
    if (!head) {
      head = root.document.createElement("button");
      head.type = "button"; head.className = "side-head";
      head.innerHTML = "<b></b><span></span><i></i>";
      head.addEventListener("click", () => {
        chosen[side] = !el.classList.contains("is-min");
        paint(side);
        if (!chosen[side]) el.querySelector("select,textarea")?.focus?.({preventScroll: true});
      });
      el.prepend(head);
    }
    if (last[side] !== (info.key || "")) { if (last[side].split("|")[0] !== String(info.key || "").split("|")[0]) chosen[side] = null; last[side] = info.key || ""; }
    head.querySelector("b").textContent = "Army " + side.toUpperCase() + (info.faction ? " · " + info.faction : "");
    head.querySelector("span").textContent = heading(info);
    el._compact = info;
    paint(side);
  }
  function paint(side) {
    const el = card(side), head = el?.querySelector(".side-head"); if (!head) return;
    const typing = el.contains(root.document.activeElement) && root.document.activeElement !== head;
    const min = closed(el._compact, chosen[side], typing);
    el.classList.toggle("is-min", min);
    head.setAttribute("aria-expanded", String(!min));
    head.querySelector("i").textContent = min ? "Edit" : "Close";
  }
  function forecastContext(armies, world, skill, game) {
    const inputs = world ? "worldwide faction results" + (skill ? " and selected skill" : "")
      : "German faction results and " + (game==="aos" ? "battle formations" : "detachments");
    const [a,b]=armies;
    const partial=armies.some(x=>!x || x.partial || !Number.isFinite(x.tot));
    const issue=partial ? "Incomplete roster or prices. Review both lists."
      : a.tot!==b.tot ? "Unequal rosters · "+a.tot.toLocaleString()+" vs "+b.tot.toLocaleString()+" pts." : "";
    return {issue, label:"Historical faction estimate · "+inputs+". List points, units and equipment are excluded."};
  }
  function open(side) { chosen[side] = false; paint(side); }
  function init() {
    const doc = root.document, wrap = doc?.getElementById("listcomp-wrap");
    if (wrap) wrap.open = !(root.matchMedia && root.matchMedia(NARROW).matches);
    const call = doc?.getElementById("call"), out = doc?.getElementById("glance");
    if (call && out && root.MutationObserver) {
      const copy = () => {
        out.hidden = !call.textContent.trim();
        const details = doc.createElement("details");
        details.open = !!out.querySelector("details[open]");
        const summary = doc.createElement("summary");
        summary.textContent = "Historical faction estimate";
        const link = doc.createElement("a");
        link.href = "#tactics";
        link.textContent = "Check the selected units and gear in Tactics";
        details.append(summary,...[...call.childNodes].filter(n=>!n.matches?.("[data-roster-gap]")).map(n=>n.cloneNode(true)));
        out.replaceChildren(call.querySelector("[data-roster-gap]")?.textContent || "", link, details);
      };
      new root.MutationObserver(copy).observe(call, {childList: true, characterData: true, subtree: true});
      copy();
    }
  }
  const api = {forecastContext, heading, closed, set, open, init};
  if (node) module.exports = api;
  else {
    root.WHCompact = api;
    if (root.document?.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init); else init();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
