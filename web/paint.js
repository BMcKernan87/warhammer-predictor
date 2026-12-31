/* Paint: the color triangle (triadic harmony) on the painter's 12-hue wheel.
 * Pick a main color and the two supporting colors are the ones a third of the way
 * round on each side. The wheel is the traditional red-yellow-blue one taught in art,
 * not the screen's red-green-blue one. Swatches are examples of a hue, not named paints.
 * Exposes WHPaint. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  // Clockwise from the top of the wheel, in painter's order.
  const HUES = [
    ["yellow", "Yellow", "#f5d327"], ["yellow-orange", "Yellow-orange", "#f2a71e"], ["orange", "Orange", "#ec7a1c"],
    ["red-orange", "Red-orange", "#dc4a22"], ["red", "Red", "#c01f2b"], ["red-violet", "Red-violet", "#8f2466"],
    ["violet", "Violet", "#5e2f8c"], ["blue-violet", "Blue-violet", "#3d3f9f"], ["blue", "Blue", "#1f5fb0"],
    ["blue-green", "Blue-green", "#138a8f"], ["green", "Green", "#2f8f46"], ["yellow-green", "Yellow-green", "#95b92e"]
  ].map(([id, name, hex]) => ({id, name, hex}));
  const KEY = "wh-paint-main-v1", START = "red";
  const find = id => HUES.findIndex(h => h.id === id);
  // The main color, then the two supporting colors; null for a color that is not on the wheel.
  function triad(id) {
    const i = find(id);
    return i < 0 ? null : [0, 4, 8].map(step => HUES[(i + step) % 12]);
  }
  // Point at radius r for a place on the wheel (0 is the top, one step is 30 degrees).
  function at(step, r) {
    const a = (step * 30 - 90) * Math.PI / 180;
    return [150 + r * Math.cos(a), 150 + r * Math.sin(a)].map(n => n.toFixed(2)).join(" ");
  }
  const wedge = i => `M${at(i - .5, 142)}A142 142 0 0 1 ${at(i + .5, 142)}L${at(i + .5, 94)}A94 94 0 0 0 ${at(i - .5, 94)}Z`;
  function html() {
    return `<div class="card paint-card">
      <svg class="paint-wheel" viewBox="0 0 300 300" aria-hidden="true">
        ${HUES.map((h, i) => `<path d="${wedge(i)}" fill="${h.hex}" data-paint-pick="${h.id}"><title>${h.name}</title></path>`).join("")}
        <polygon class="paint-tri"/>
        <g class="paint-dots"></g>
      </svg>
      <div class="paint-side">
        <h3 id="paint-pick-h">Main color</h3>
        <div class="paint-picks" role="group" aria-labelledby="paint-pick-h">
          ${HUES.map(h => `<button type="button" data-paint-pick="${h.id}" aria-pressed="false"><i style="background:${h.hex}"></i>${h.name}</button>`).join("")}
        </div>
      </div>
      <div class="paint-out" aria-live="polite"></div>
    </div>
    <p class="note">The triangle joins three colors spaced evenly round the painter's color wheel. A common way to use it: let the main color cover most of the model, and keep the two supporting colors for smaller areas and details. The swatches show the color family, so any lighter, darker or duller shade of it works too.</p>`;
  }
  function render(host, id) {
    const set = triad(id); if (!set) return false;
    if (!host.querySelector(".paint-card")) host.innerHTML = html();
    const places = set.map(h => find(h.id));
    host.querySelector(".paint-tri").setAttribute("points", places.map(p => at(p, 88)).join(" "));
    host.querySelector(".paint-dots").innerHTML = set.map((h, n) => { const [x, y] = at(places[n], 88).split(" "); return `<circle cx="${x}" cy="${y}" r="${n ? 9 : 13}" fill="${h.hex}"/>`; }).join("");
    for (const b of host.querySelectorAll("button[data-paint-pick]")) b.setAttribute("aria-pressed", String(b.dataset.paintPick === id));
    host.querySelector(".paint-out").innerHTML = set.map((h, n) =>
      `<div class="paint-chip${n ? "" : " paint-main"}"><i style="background:${h.hex}"></i><div><span class="src">${n ? "Supporting color" : "Main color"}</span><b>${h.name}</b></div></div>`).join("");
    return true;
  }
  function init() {
    const host = root.document?.getElementById("paint-host"); if (!host) return;
    let saved = null; try { saved = root.localStorage.getItem(KEY); } catch { /* storage is off: open on the default */ }
    render(host, triad(saved) ? saved : START);
    host.addEventListener("click", e => {
      const id = e.target.closest?.("[data-paint-pick]")?.dataset.paintPick;
      if (!id || !render(host, id)) return;
      try { root.localStorage.setItem(KEY, id); } catch { /* the choice lasts until the page closes */ }
    });
  }
  const api = {HUES, KEY, triad, render, init};
  if (node) module.exports = api;
  else {
    root.WHPaint = api;
    if (root.document?.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init); else init();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
