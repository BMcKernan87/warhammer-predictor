/* Inspect one revealed map. Only the SVG viewBox changes, so pins, paths and
 * tap-to-place share the same coordinate transform even on a resized phone. */
(function (root) {
  "use strict";
  const scales = [1, 1.5, 2, 3, 4];
  const directions = {left:[-1,0], right:[1,0], up:[0,-1], down:[0,1]};
  const keys = new Map(Object.entries({ArrowLeft:"left", ArrowRight:"right", ArrowUp:"up",
    ArrowDown:"down", "+":"in", "=":"in", "-":"out", Home:"reset"}));
  function create(host) {
    const button = (action, label, symbol) =>
      `<button type="button" data-camera="${action}" aria-label="${label}" title="${label}">${symbol}</button>`;
    host.innerHTML = `<details class="pip-camera" hidden>
      <summary>Map view · <span data-camera-scale></span></summary>
      <div role="group" aria-label="Map controls">
        <div>${button("out","Zoom out","−")}${button("in","Zoom in","+")}${button("reset","Reset view","Reset view")}</div>
        <div>${button("left","Pan left","←")}${button("up","Pan up","↑")}${button("down","Pan down","↓")}${button("right","Pan right","→")}</div>
        <label class="pip-out"><input type="checkbox" data-camera-follow>Follow selected unit</label>
      </div><span role="status" class="src"></span></details>`;
    const panel = host.querySelector(".pip-camera"), follow = panel.querySelector("[data-camera-follow]");
    const status = panel.querySelector("[role=status]"), scale = panel.querySelector("[data-camera-scale]");
    let svg, original, width, height, target, name, tokens = [];
    let zoom = 0, x = .5, y = .5, destroyed = false;
    function reset() { zoom = 0; x = y = .5; follow.checked = false; }
    function draw() {
      if (!svg) return;
      // An unplaced selection has no location to track. Return to the overview
      // instead of carrying its position across a hidden action or a rewind.
      const following = follow.checked;
      if (following) {
        x = target ? target.x / width : .5;
        y = target ? target.y / height : .5;
      }
      const z = following && !target ? 1 : scales[zoom];
      const bound = v => Math.min(1 - .5 / z, Math.max(.5 / z, v));
      x = bound(x); y = bound(y);
      const left = (x - .5 / z) * width, top = (y - .5 / z) * height;
      svg.setAttribute("viewBox", z === 1 ? original : [left, top, width / z, height / z].join(" "));
      // Keep clipped tokens out of keyboard navigation. Every unit remains
      // selectable via its full-size roster button.
      for (const t of tokens) {
        const inside = t.x >= left && t.y >= top && t.x <= left + width / z && t.y <= top + height / z;
        t.element.setAttribute("tabindex", inside ? "0" : "-1");
      }
      scale.textContent = z * 100 + "%";
      status.textContent = following ? (target ? "Following " + name + "." : "Select a unit on the board to follow it.")
        : z === 1 ? "Zoom in to pan. Arrow keys pan while these controls have focus." : "Use the arrows to pan.";
      const active = panel.ownerDocument.activeElement;
      for (const b of panel.querySelectorAll("button")) {
        const action = b.dataset.camera;
        b.disabled = action === "in" ? z === scales.at(-1) : action === "reset" ? !following && z === 1 : z === 1;
        if (b.disabled && b === active) panel.querySelector("summary").focus({preventScroll:true});
      }
    }
    function move(action) {
      if (!svg || panel.querySelector(`[data-camera="${action}"]`).disabled) return;
      if (action === "reset") reset();
      else if (action === "in" || action === "out") {
        if (follow.checked && !target) reset();
        zoom += action === "in" ? 1 : -1;
        if (!zoom) reset();
      } else {
        follow.checked = false;
        const [dx,dy] = directions[action];
        x += dx / (3 * scales[zoom]); y += dy / (3 * scales[zoom]);
      }
      draw();
    }
    panel.onclick = e => { if (e.target.dataset.camera) move(e.target.dataset.camera); };
    panel.onkeydown = e => {
      if (e.ctrlKey || e.metaKey || e.altKey || !keys.has(e.key)) return;
      e.stopPropagation(); e.preventDefault(); move(keys.get(e.key));
    };
    follow.onchange = () => {
      if (follow.checked && !zoom) zoom = 2;
      if (!follow.checked && !target) reset();
      draw();
    };
    function release() {
      if (svg) svg.setAttribute("viewBox", original);
      for (const t of tokens) t.element.setAttribute("tabindex","0");
      svg = target = null; tokens = [];
    }
    function update(mapHost, frame, focusUnitId) {
      if (destroyed) return;
      release();
      status.textContent = "";
      const next = mapHost?.querySelector(".pip-gmap-svg");
      original = next?.getAttribute("viewBox");
      if (!original) { panel.hidden = true; return; }
      [, , width, height] = original.split(/\s+/).map(Number);
      if (![width,height].every(n => Number.isFinite(n) && n > 0)) { panel.hidden = true; return; }
      svg = next;
      for (const element of svg.querySelectorAll(".pip-gmap-token")) {
        const p = /^translate\(([\d.]+) ([\d.]+)\)$/.exec(element.getAttribute("transform"));
        if (p) tokens.push({element, x:Number(p[1]), y:Number(p[2])});
      }
      // Follow the numbered badge rendered in this frame, including any
      // crowd offset. A badge in a schematic is never a measured position.
      target = tokens.find(t => t.element.dataset.gameMapUnit === focusUnitId);
      name = frame.units.find(u => u.id === focusUnitId)?.name || "selected unit";
      panel.hidden = false;
      draw();
    }
    function destroy() {
      destroyed = true;
      release();
      panel.onclick = panel.onkeydown = follow.onchange = null;
      panel.remove();
    }
    return {update, destroy};
  }
  if (typeof module !== "undefined" && module.exports) module.exports = {create};
  else root.WHGameCamera = {create};
})(typeof globalThis !== "undefined" ? globalThis : this);
