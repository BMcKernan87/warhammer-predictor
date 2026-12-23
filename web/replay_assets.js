/* Optional Study tools. No dynamic filenames come from the report or URL. */
(function (root) {
  "use strict";
  const views = new Map(["screen","reach","reply","pressure","loss","overlays"].map(id =>
    [id, ["game_" + id + (id === "overlays" ? "" : "_view") + ".js",
      "WHGame" + id[0].toUpperCase() + id.slice(1) + "View"]]));
  const frames = ["Match","Motion","Identity","Media","Scan","Queue","Review"].map(name =>
    ["game_frame_" + name.toLowerCase() + ".js", "WHGameFrame" + name]);
  const pending = new Map();
  function load([file, key]) {
    if (root[key]) return Promise.resolve();
    if (pending.has(file)) return pending.get(file);
    const promise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = file;
      script.onerror = () => {
        script.remove();
        pending.delete(file);
        reject(new Error("Unavailable replay tool " + file));
      };
      script.onload = () => root[key] ? resolve() : script.onerror();
      document.head.appendChild(script);
    });
    pending.set(file, promise);
    return promise;
  }
  function show(host, files, render) {
    let active = true, release;
    const status = document.createElement("div");
    status.setAttribute("role", "status");
    host.replaceChildren(status);
    const current = () => active && status.parentNode === host && host.isConnected;
    async function start() {
      status.textContent = "Loading replay tools…";
      try {
        // Scan captures Motion at evaluation time. Stop before evaluating
        // dependent modules if a download fails so retry starts cleanly.
        for (const file of files) if (!root[file[1]]) await load(file);
      } catch {
        if (!current()) return;
        status.textContent = "Couldn’t load replay tools. ";
        const retry = document.createElement("button");
        retry.type = "button";
        retry.textContent = "Retry";
        retry.onclick = start;
        status.appendChild(retry);
        return;
      }
      if (!current()) return;
      status.remove();
      release = render();
    }
    start();
    return () => { if (active) { active = false; release?.(); } };
  }
  function frameSession() {
    let session, stop;
    return {
      mount(host, options) {
        stop?.();
        stop = show(host, frames, () => {
          session ||= root.WHGameFrameReview.session();
          return session.mount(host, options);
        });
        return stop;
      },
      clear() { stop?.(); session?.clear(); session = null; }
    };
  }
  root.WHReplayAssets = {
    supports: id => views.has(id),
    trial: (id, host, render) => show(host, [views.get(id)], render),
    frames: frameSession
  };
})(window);
