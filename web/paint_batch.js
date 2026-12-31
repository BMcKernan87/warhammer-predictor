/* Batches: a checklist for painting a group of models step by step, with drying timers. A timer is stored as the
 * time it ends, so closing the page does not lose it, but the page cannot alert anyone while it is closed.
 * Exposes WHPaintBatch. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const STEPS = ["Prime", "Base colors", "Contrast or shade", "Highlights", "Details", "Base", "Varnish"], DRY = [10, 20, 30, 60, 120];
  const progress = b => Math.round(100 * b.steps.reduce((t, s) => t + s.done, 0) / (b.count * b.steps.length));
  // The first step that is not finished, and whether it has to wait for the step before it to dry.
  function next(b, now) {
    const i = b.steps.findIndex(s => s.done < b.count); if (i < 0) return {text: "All done.", done: true};
    const s = b.steps[i], wet = b.steps.find(x => x.until > now), left = b.count - s.done;
    return {i, wet: !!wet, text: (wet ? `${wet.name} is drying. ` : "") + `Next: ${s.name}, ${left} ${left === 1 ? "model" : "models"} to go.`};
  }
  const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = n => String(n).padStart(2, "0"); return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`; };
  const time = (n, dry) => dry < 60 ? `${dry} min` : `${dry / 60} hr`;
  function mount(el, ctx, now = () => Date.now()) {
    const {log, esc} = ctx;
    el.innerHTML = `<div class="card"><h3>Start a batch</h3><form class="paint-new"><label for="paint-b-name">Unit<input id="paint-b-name" maxlength="80" required placeholder="Gutrippaz"></label><label for="paint-b-count">Models<input id="paint-b-count" type="number" inputmode="numeric" min="1" max="200" value="10" required></label>
      <label for="paint-b-steps" class="paint-wide">Steps, one per line<textarea id="paint-b-steps" rows="7">${STEPS.join("\n")}</textarea></label><button type="submit" class="paint-btn">Start batch</button></form><p class="src" role="status" id="paint-b-msg"></p></div><div class="paint-batches"></div>`;
    const $ = q => el.querySelector(q), out = $(".paint-batches"), msg = $("#paint-b-msg");
    const card = b => {
      const t = now(), n = next(b, t), pct = progress(b), k = `data-id="${esc(b.id)}"`;
      return `<article class="card paint-batch" aria-label="${esc(b.name)}"><div class="paint-mix-top"><h3 tabindex="-1" data-key="${esc(b.id)}">${esc(b.name)} · ${b.count}</h3><button type="button" class="lnk" data-b-remove ${k} aria-label="Delete ${esc(b.name)}">Delete</button></div>
        <div class="paint-progress" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div><p class="paint-next">${pct}% painted. ${esc(n.text)}</p>
        <ul class="paint-steps">${b.steps.map((s, i) => { const key = `${esc(b.id)}-${i}`, at = `${k} data-i="${i}"`, full = s.done >= b.count; return `<li class="${full ? "is-done" : i === n.i ? "is-next" : ""}"><div class="paint-s-name"><b>${esc(s.name)}</b><span class="src">${s.done} of ${b.count}</span></div>
          <div class="paint-step"><button type="button" data-b-step="-1" ${at} data-key="${key}-less" aria-label="One fewer done: ${esc(s.name)}"${s.done ? "" : " disabled"}>−</button><button type="button" data-b-step="1" ${at} data-key="${key}-more" aria-label="One more done: ${esc(s.name)}"${full ? " disabled" : ""}>+</button><button type="button" data-b-all ${at} data-key="${key}-all" aria-label="${full ? "Clear" : "All done"}: ${esc(s.name)}">${full ? "Clear" : "All"}</button></div>
          <div class="paint-dry">${s.until > t ? `<b data-until="${s.until}">${clock(s.until - t)}</b><button type="button" class="lnk" data-b-stop ${at} data-key="${key}-dry" aria-label="Stop drying timer: ${esc(s.name)}">Stop</button>` : `<select data-b-dry ${at} aria-label="Drying time: ${esc(s.name)}">${DRY.map(d => `<option value="${d}"${d === s.dry ? " selected" : ""}>${time(0, d)}</option>`).join("")}</select><button type="button" class="lnk" data-b-start ${at} data-key="${key}-dry" aria-label="Start drying timer: ${esc(s.name)}">${s.until ? "Dry again" : "Start drying"}</button>`}</div></li>`; }).join("")}</ul></article>`;
    };
    let tick = 0;
    const draw = key => {
      const list = log.list("batch");
      out.innerHTML = (list.length ? `<p class="note">Go by the drying time on the bottle. Timers keep counting while the page is closed, but it can't alert you then. ${log.status()}</p>` : "") + list.map(card).join("");
      if (key) { const b = [...el.querySelectorAll("[data-key]")].find(x => x.dataset.key === key); (b?.disabled ? b.parentElement.querySelector("button:not([disabled])") : b)?.focus({preventScroll: true}); }
      root.clearInterval(tick); tick = out.querySelector("[data-until]") ? root.setInterval(count, 1000) : 0;
    };
    const count = () => { const t = now(); for (const b of out.querySelectorAll("[data-until]")) { if (+b.dataset.until <= t) { const row = b.closest("li").querySelector(".paint-s-name b").textContent, name = b.closest("article").getAttribute("aria-label"); const held = root.document.activeElement?.dataset?.key; draw(out.contains(root.document.activeElement) ? held : ""); msg.textContent = `${name}: ${row} should be dry.`; return; } b.textContent = clock(+b.dataset.until - t); } };
    const step = (id, i, f) => { const b = log.get(id); if (b?.steps[i]) log.update(id, {steps: b.steps.map((s, n) => n === i ? {...s, ...f(s, b)} : s)}); };
    el.addEventListener("submit", e => {
      e.preventDefault(); const name = $("#paint-b-name").value, count = Math.round(+$("#paint-b-count").value), steps = $("#paint-b-steps").value.split("\n").map(s => s.trim()).filter(Boolean).map(s => ({name: s, done: 0}));
      const b = steps.length && count >= 1 && count <= 200 ? log.add("batch", {name, count, steps}) : null;
      if (!b) { msg.textContent = "Give the unit a name, 1 to 200 models and at least one step."; return; }
      msg.textContent = `Started ${b.name}.`; $("#paint-b-name").value = ""; draw(b.id);
    });
    el.addEventListener("change", e => { const d = e.target.dataset; if (d.bDry !== undefined) step(d.id, +d.i, () => ({dry: +e.target.value})); });
    el.addEventListener("click", e => {
      const b = e.target.closest("button"), d = b?.dataset; if (!d?.id || !log.get(d.id)) return;
      if (d.bRemove !== undefined) { if (d.sure === undefined) { d.sure = ""; b.textContent = "Tap again to delete"; return; } log.remove(d.id); draw(); el.querySelector("h3").focus?.({preventScroll: true}); return; }
      if (d.bStep) step(d.id, +d.i, (s, u) => ({done: Math.min(u.count, Math.max(0, s.done + +d.bStep))}));
      else if (d.bAll !== undefined) step(d.id, +d.i, (s, u) => ({done: s.done >= u.count ? 0 : u.count}));
      else if (d.bStart !== undefined) step(d.id, +d.i, s => ({until: now() + s.dry * 60000}));
      else if (d.bStop !== undefined) step(d.id, +d.i, () => ({until: 0}));
      draw(d.key);
    });
    draw();
    return {logged: () => draw(out.contains(root.document.activeElement) ? root.document.activeElement.dataset.key : "")};
  }
  const api = {STEPS, progress, next, clock, mount};
  if (node) module.exports = api; else root.WHPaintBatch = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
