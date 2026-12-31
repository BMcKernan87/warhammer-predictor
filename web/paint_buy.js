/* What to buy next: which single paint would bring the most colors closer, given what is owned.
 * Tries each paint of a range against the wheel's colors and their shadows and highlights. Exposes WHPaintBuy. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const Mix = node ? require("./paint_mix.js") : root.WHPaintMix;
  const HELPS = 3; // a gain of this much is worth counting; smaller ones are within the noise of published swatches
  const targets = (hues, shades) => hues.flatMap(h => shades(h.hex).map(s => ({name: `${h.name}, ${s.name.toLowerCase()}`, hex: s.hex})));
  // Best paints first. wait() lets the page breathe between paints.
  async function rank(goals, paints, owned, wait = async () => {}) {
    const ready = [], out = [];
    for (const g of goals) { ready.push({...Mix.prepare(g.hex, owned), name: g.name}); if (ready.length % 6 === 0) await wait(0); }
    for (const [n, p] of paints.entries()) {
      const ink = Mix.ink(p.name, p.hex, p.brand), helped = ready.map(t => ({name: t.name, hex: t.hex, gain: Mix.gain(t, ink)})).filter(x => x.gain >= HELPS).sort((a, b) => b.gain - a.gain);
      if (helped.length) out.push({...p, helped, total: helped.reduce((t, x) => t + x.gain, 0)});
      if (n % 8 === 7) await wait((n + 1) / paints.length);
    }
    return out.sort((a, b) => b.total - a.total);
  }
  function mount(el, ctx) {
    const {esc} = ctx;
    el.innerHTML = `<div class="card paint-buy"><h3>What to buy next</h3>
      <p class="note">Finds the paints that would bring the most colors within reach, given what you already own.</p>
      <div class="paint-bar"><label for="paint-buy-range">Range<select id="paint-buy-range"><option>Pro Acryl</option></select></label>
        <label for="paint-buy-goal">For<select id="paint-buy-goal"><option value="all">Every color on the wheel</option><option value="scheme">My current color scheme</option></select></label>
        <button type="button" class="paint-btn" data-buy>Find paints</button></div>
      <p class="src" role="status" id="paint-buy-msg"></p><ol class="paint-buys"></ol></div>`;
    const $ = q => el.querySelector(q), msg = $("#paint-buy-msg"), list = $(".paint-buys"); let run = 0, filled = false;
    const ranges = () => { const n = new Map(); for (const p of ctx.catalog.values()) if (p.kind === "paint") n.set(p.brand, (n.get(p.brand) || 0) + 1); return [...n].filter(([, c]) => c >= 20).map(([b]) => b).sort((a, b) => a.localeCompare(b)); };
    const fill = async () => { if (filled || !await ctx.loadList()) return; filled = true; const s = $("#paint-buy-range"), was = s.value; s.innerHTML = ranges().map(b => `<option${b === was ? " selected" : ""}>${esc(b)}</option>`).join(""); };
    $("[data-buy]").addEventListener("click", async () => {
      const my = ++run, brand = $("#paint-buy-range").value, owned = ctx.shelf.owned(), scheme = $("#paint-buy-goal").value === "scheme"; list.innerHTML = ""; msg.textContent = "Checking…";
      if (!await ctx.loadList()) { msg.textContent = "The paint list could not be loaded. Try again in a moment."; return; }
      await fill(); if (my !== run) return;
      const goals = targets(scheme ? ctx.scheme() : ctx.HUES, ctx.shades), paints = [...ctx.catalog.values()].filter(p => p.kind === "paint" && p.brand === brand && !/fluor|neon/i.test(p.name) && !Mix.ownedIn(p.brand, p.name, owned));
      const best = await rank(goals, paints, owned, part => new Promise(ok => { if (my === run && part) msg.textContent = `Checking… ${Math.round(part * 100)}%`; root.setTimeout(ok, 0); })); if (my !== run) return;
      msg.textContent = best.length ? `Best of ${paints.length} ${brand} paints you don't own, checked against ${goals.length} colors.` : `None of the ${paints.length} ${brand} paints you don't own would clearly help here. Your shelf covers these colors about as well.`;
      list.innerHTML = best.slice(0, 5).map(p => `<li><i style="background:${p.hex}"></i><div><b>${esc(p.name)}</b><span class="src">${esc(p.brand)}${p.number ? " · " + esc(p.number) : ""} · helps ${p.helped.length} of ${goals.length} colors</span>
        <div class="paint-helps">${p.helped.slice(0, 6).map(h => `<span><i style="background:${h.hex}"></i>${esc(h.name)}</span>`).join("")}</div></div><button type="button" class="paint-btn" data-paint-add="${root.WHPaintShelf.idOf(p.brand, p.name)}" aria-label="I own ${esc(p.name)} now">I own it now</button></li>`).join("") + "";
      if (best.length) msg.textContent += " Estimates only: a close second may suit you just as well.";
    });
    return {
      shown: tab => { if (tab === "mine") fill(); },
      // Owning one of these changes the answer, so an old list is marked rather than left to mislead.
      update() { if (!list.children.length) return; for (const b of list.querySelectorAll("[data-paint-add]")) { const p = ctx.catalog.get(b.dataset.paintAdd); if (p && Mix.ownedIn(p.brand, p.name, ctx.shelf.owned())) { b.disabled = true; b.textContent = "Added"; msg.textContent = "Your paints changed. Tap Find paints to check again."; } } }
    };
  }
  const api = {HELPS, targets, rank, mount};
  if (node) module.exports = api; else root.WHPaintBuy = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
