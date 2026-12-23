/* Loads the replay viewer when a player first needs it (burndown 50). The logic other parts of the page depend on (game
 * records, saved plans, course replays) loads with the page. The map, drills and video tools below wait until the Games
 * tab or a replay is opened. Exposes WHReplayTools. */
(function (root) {
  "use strict";
  const GROUPS = {
    // in dependency order
    viewer: ["game_map_view", "game_formation_view", "game_screen_view", "game_detour_view", "game_reach", "game_reach_view", "game_reply_view",
      "game_pressure", "game_pressure_view", "game_overlays", "game_loss", "game_loss_view", "game_checkpoint_view", "game_move_view",
      "game_sequence_view", "game_model_view", "game_camera", "game_branch_ui"],
    // only for studying a transcript next to its own video
    frames: ["game_frame_match", "game_frame_motion", "game_frame_identity", "game_frame_media", "game_frame_scan", "game_frame_queue", "game_frame_review"]
  };
  const state = {}; // group -> {done, from, running}
  let waiting = null;
  function insert(src) {
    return new Promise((ok, fail) => {
      const s = root.document.createElement("script");
      s.src = src; s.async = false; // fetched together, run in order
      s.onload = () => ok();
      s.onerror = () => { s.remove(); fail(Error(src)); };
      root.document.head.append(s);
    });
  }
  const ready = groups => groups.every(g => state[g]?.done);
  function loadGroup(name) {
    const st = state[name] ||= {done: false, from: 0, running: null};
    if (st.done) return Promise.resolve();
    if (st.running) return st.running;
    const files = GROUPS[name].slice(st.from);
    // A file that ran after a failed one may have looked for it, so a retry starts again at the first failure.
    st.running = Promise.allSettled(files.map(f => api.insert(f + ".js"))).then(rs => {
      st.running = null;
      const bad = rs.findIndex(r => r.status === "rejected");
      if (bad >= 0) { st.from += bad; throw rs[bad].reason; }
      st.done = true;
    });
    return st.running;
  }
  const load = groups => Promise.all(groups.map(loadGroup));
  function notice(html) {
    let el = root.document.getElementById("replay-tools");
    if (!html) { el?.remove(); return null; }
    if (!el) {
      el = root.document.createElement("div");
      el.id = "replay-tools"; el.className = "replay-tools card"; el.setAttribute("role", "status");
      root.document.body.append(el);
    }
    el.innerHTML = html;
    return el;
  }
  // True when the tools are here. Otherwise loads them, runs `then` once they are, and offers a retry if they don't arrive.
  // Only the latest request is kept, so a second tap opens what was tapped last.
  function need(groups, then) {
    if (ready(groups)) return true;
    waiting = {groups, then};
    attempt();
    return false;
  }
  function attempt() {
    const mine = waiting;
    notice("Loading the replay tools…");
    load(mine.groups).then(() => {
      if (waiting !== mine) return;
      waiting = null; notice("");
      mine.then?.();
    }, () => {
      if (waiting !== mine) return;
      const el = notice('The replay tools didn\'t load. Check your connection. Nothing you typed was lost. <button type="button" class="go sm" data-tools-retry>Try again</button> <button type="button" class="lnk" data-tools-close>Not now</button>');
      el.querySelector("[data-tools-retry]").onclick = attempt;
      el.querySelector("[data-tools-close]").onclick = () => { waiting = null; notice(""); };
    });
  }
  // Fetch ahead without saying anything; a failure here is retried when the tools are needed.
  const ahead = () => load(["viewer"]).catch(() => {});
  const api = {GROUPS, insert, ready, load, need, ahead};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHReplayTools = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
