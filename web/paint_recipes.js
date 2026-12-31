/* Recipes: saved mixes, how each came out, and what to add when one missed. A recipe marked as worked is
 * offered first wherever that color comes up again. Exposes WHPaintRecipes. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const Mix = node ? require("./paint_mix.js") : root.WHPaintMix;
  const STEP = .5, WHY = {dark: "too dark", light: "too light", dull: "too dull", vivid: "too bright"};
  const amount = n => n === .5 ? "half a part" : n + (n === 1 ? " part" : " parts");
  // The recipe with one paint's amount changed; a paint taken to nothing leaves, but the last one stays.
  function change(list, i, by) {
    const next = list.map((p, n) => n === i ? {...p, parts: Math.min(40, Math.max(0, p.parts + by))} : p).filter(p => p.parts > 0);
    return next.length ? next : list;
  }
  // The recipe with the suggested paint added.
  const apply = (list, fix) => { const at = list.findIndex(p => p.name === fix.name && p.hex === fix.hex); return at < 0 ? [...list, {name: fix.name, from: fix.from, hex: fix.hex, parts: fix.add}] : change(list, at, fix.add); };
  function mount(el, ctx) {
    const {log, esc, RESULT} = ctx;
    const card = r => {
      const e = Mix.estimate(r.parts, r.hex), fix = WHY[r.result] ? Mix.fix(r.parts, r.result, ctx.shelf.owned()) : null, k = `data-id="${esc(r.id)}"`;
      return `<article class="card paint-recipe" aria-label="${esc(r.name)}"><div class="paint-mix-top"><h3 tabindex="-1" data-key="${esc(r.id)}">${esc(r.name)}</h3><button type="button" class="lnk" data-r-remove ${k} aria-label="Delete ${esc(r.name)}">Delete</button></div>
        ${ctx.versus(r.hex, "Target", e.hex, "Estimated result")}
        <ul class="paint-names paint-parts">${r.parts.map((p, i) => `<li><i style="background:${p.hex}"></i><span><b>${esc(p.name)}</b><span class="src">${esc(p.from)}</span></span><span class="paint-step"><button type="button" data-r-part="${i}" data-by="-1" ${k} data-key="${esc(r.id)}-${i}-less" aria-label="Less ${esc(p.name)}">−</button><b>${amount(p.parts)}</b><button type="button" data-r-part="${i}" data-by="1" ${k} data-key="${esc(r.id)}-${i}-more" aria-label="More ${esc(p.name)}">+</button></span></li>`).join("")}</ul>
        <div class="paint-bar" role="group" aria-label="How did it come out?"><span class="src">How did it come out?</span>${Object.entries(RESULT).map(([v, t]) => `<button type="button" class="paint-btn" data-r-result="${v}" ${k} data-key="${esc(r.id)}-${v}" aria-pressed="${r.result === v}">${t}</button>`).join("")}</div>
        ${r.result === "worked" ? '<p class="note">This recipe now comes up first when you look up this color.</p>' : ""}
        ${WHY[r.result] ? fix ? `<div class="paint-fix"><p><b>Try adding ${amount(fix.add)} of ${esc(fix.name)}</b>, a little at a time. It should bring a mix that came out ${WHY[r.result]} back toward the target.</p><button type="button" class="paint-btn" data-r-fix ${k}>Add it to the recipe</button></div>` : `<p class="note">Nothing on your shelf is a clear fix for a mix that came out ${WHY[r.result]}. What to buy next, under My paints, may help.</p>` : ""}
        <label>Notes<textarea ${k} data-r-note maxlength="600" rows="2" placeholder="What you changed, how many coats, what it is for">${esc(r.note)}</textarea></label></article>`;
    };
    const draw = key => {
      const list = log.list("recipe");
      el.innerHTML = (list.length ? `<p class="note">Change the parts to match what you really mixed, then say how it came out. ${log.status()}</p>` : `<div class="card"><h3>No recipes yet</h3><p>Open a paint under Colors, or match a color from a photo, and choose <b>Save this recipe</b>. Come back here to say how it came out.</p></div>`) + `<div class="paint-recipes">${list.map(card).join("")}</div>`;
      if (key) [...el.querySelectorAll("[data-key]")].find(x => x.dataset.key === key)?.focus({preventScroll: true});
    };
    let stale = false, timer = 0;
    const typing = () => el.contains(root.document.activeElement) && root.document.activeElement.matches("textarea");
    const refresh = () => { if (typing()) stale = true; else { stale = false; draw(); } };
    const keep = t => { root.clearTimeout(timer); const r = log.get(t.dataset.id); if (r && r.note !== t.value) log.update(t.dataset.id, {note: t.value}); };
    el.addEventListener("input", e => { if (e.target.matches("[data-r-note]")) { root.clearTimeout(timer); timer = root.setTimeout(() => keep(e.target), 700); } });
    el.addEventListener("focusout", e => { if (e.target.matches("[data-r-note]")) { keep(e.target); if (stale) root.setTimeout(() => { if (stale && !typing()) refresh(); }, 300); } });
    el.addEventListener("click", e => {
      const b = e.target.closest("button"), d = b?.dataset, r = d && log.get(d.id); if (!r) return;
      if (d.rRemove !== undefined) {
        if (d.sure === undefined) { d.sure = ""; b.textContent = "Tap again to delete"; return; }
        log.remove(r.id); draw(); el.querySelector("h3")?.focus?.({preventScroll: true}); return;
      }
      if (d.rPart !== undefined) log.update(r.id, {parts: change(r.parts, +d.rPart, +d.by * STEP), result: ""});
      else if (d.rResult) log.update(r.id, {result: r.result === d.rResult ? "" : d.rResult});
      else if (d.rFix !== undefined) { const fix = Mix.fix(r.parts, r.result, ctx.shelf.owned()); if (fix) log.update(r.id, {parts: apply(r.parts, fix), result: ""}); }
      draw(d.key || r.id);
    });
    draw();
    return {update: refresh, logged: refresh};
  }
  const api = {change, apply, amount, mount};
  if (node) module.exports = api; else root.WHPaintRecipes = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
