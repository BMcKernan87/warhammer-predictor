/* Armies: color schemes for every faction of the chosen game, each worked out in the person's own paints and
 * ready to try on a figure. The schemes are in paint_armies_data.js. Exposes WHPaintArmies. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const Data = node ? require("./paint_armies_data.js") : root.WHPaintArmiesData, Mix = node ? require("./paint_mix.js") : root.WHPaintMix;
  const KEY = "wh-paint-army-v1", FIRST = {"40k": "Orks", aos: "Ironjawz"};
  // Metallics cannot be mixed from ordinary paint, so each names one from each brand.
  const METALS = {gold: ["Retributor Armour", "Rich Gold"], brass: ["Runelord Brass", "Light Bronze"], bronze: ["Castellax Bronze", "Bronze"], copper: ["Hashut Copper", "Copper"], silver: ["Stormhost Silver", "Silver"], steel: ["Leadbelcher", "Dark Silver"]};
  // Spread a scheme over a preview figure: areas with a matching name first, then the rest in order of size.
  const WANT = {
    knight: [["armor", /^(armor|metal body|suit|coat|uniform|shroud|bone|robes|skin|cloth|panels)$/i], ["cloak", /cloak|robes|cloth|trousers|fatigues|panels|suit|shadow|hides/i], ["tabard", null], ["shield", null]],
    brute: [["skin", /^(skin|fur|scales|bark|squig|flesh)$/i], ["armor", /armor|carapace|gut plate|coat|suit|camo|leather|robes|leaves|crest|hide|furs/i], ["cloth", null]]
  };
  function toFigure(figure, scheme, start) {
    const out = {...start}, left = [...scheme.colors], take = test => { const i = left.findIndex(test); return i < 0 ? null : left.splice(i, 1)[0]; };
    for (const [area, like] of WANT[figure]) { const c = (like && take(x => like.test(x.area))) || (area === "armor" && figure === "knight" ? left.shift() : take(x => !x.metal && !/glow|eyes|lenses|lens|gems/i.test(x.area))); if (c) out[area] = c.hex; else if (area !== "armor") out[area] = out.cloak || out.armor; }
    const metal = take(x => x.metal), hide = take(x => /leather|hides|belts/i.test(x.area)), bone = take(x => /bone|claws|horns|teeth|skulls/i.test(x.area));
    if (metal) out.metal = metal.hex; if (hide) out.leather = hide.hex; if (bone && "bone" in out) out.bone = bone.hex;
    return out;
  }
  // One short line on how to get a color from what is owned.
  function plan(c, owned) {
    if (c.metal) { const [gw, pa] = METALS[c.key], own = Mix.ownedIn("Citadel", gw, owned) ? gw : Mix.ownedIn("Pro Acryl", pa, owned) ? pa : owned.added.find(p => p.kind === "metal" && Mix.difference(Mix.toLab(Mix.toLinear(p.hex)), Mix.toLab(Mix.toLinear(c.hex))) < 16)?.name;
      return {text: own ? `${own}, which you own` : `Needs a metallic, such as Citadel ${gw} or Pro Acryl ${pa}`, have: !!own}; }
    const r = Mix.recipe(c.hex, owned), w = Mix.contrast(c.hex, owned); if (!r && !w) return {text: "Nothing you own is near this yet", have: false};
    const mix = r && (r.parts.length > 1 ? r.parts.map(p => `${p.parts} ${p.name}`).join(" + ") : r.parts[0].name);
    // A single coat is less work, so it wins when it lands about as close.
    return w && (!r || w.difference <= r.difference + 1.5) ? {text: `${w.name}, one coat over white`, have: true, match: w.match} : {text: mix, have: true, match: r.match};
  }
  function mount(el, ctx) {
    const {esc} = ctx, doc = root.document;
    let pick = {...FIRST}, open = "", mixing = -1;
    try { const k = JSON.parse(ctx.load(KEY)); for (const g of Object.keys(FIRST)) if (Data.armies[g][k?.[g]]) pick[g] = k[g]; } catch { /* nothing kept */ }
    const game = () => doc.getElementById("gaos")?.getAttribute("aria-pressed") === "true" ? "aos" : "40k", army = () => Data.armies[game()][pick[game()]];
    const label = n => n === "Khazalite Holds" ? "Khazalite Holds (with Fyreslayers)" : n;
    const detail = s => { const owned = ctx.shelf.owned();
      return `<div class="paint-plan"><ul class="paint-names">${s.colors.map((c, i) => { const p = plan(c, owned); return `<li><i style="background:${c.hex}"></i><span><b>${esc(c.area)}: ${c.label.toLowerCase()}</b><span class="src">${esc(p.text)}${p.match ? " · " + p.match.toLowerCase() : ""}</span></span>${c.metal ? "" : `<button type="button" class="lnk" data-a-mix="${i}" data-key="mix-${i}" aria-expanded="${mixing === i}" aria-label="How to mix ${esc(c.area)}">Mix</button>`}</li>`; }).join("")}</ul>
        ${mixing >= 0 ? `<div class="paint-mix"><div class="paint-mix-top"><h4 tabindex="-1">${esc(s.name)}: ${esc(s.colors[mixing].area.toLowerCase())}</h4><button type="button" class="lnk" data-a-close>Close</button></div>${ctx.ways({hex: s.colors[mixing].hex, name: `${s.name}: ${s.colors[mixing].area}`})}</div>` : ""}</div>`; };
    const card = s => { const on = open === s.name; return `<article class="card paint-army${on ? " is-open" : ""}" aria-label="${esc(s.name)}"><div class="paint-bands" aria-hidden="true">${s.colors.map((c, i) => `<i style="background:${c.hex};flex:${[5, 3, 2, 1][i] || 1}"></i>`).join("")}</div>
        <div class="paint-mix-top"><h3>${esc(s.name)}</h3><span class="paint-tag${s.lore ? " is-lore" : ""}">${s.lore ? "From the lore" : "Our idea"}</span></div>
        <p>${esc(s.why)}</p>${s.note ? `<p class="src">${esc(s.note)}</p>` : ""}
        <p class="src">${s.colors.map(c => c.label).join(", ")}</p>
        <div class="paint-bar"><button type="button" class="paint-btn" data-a-open="${esc(s.name)}" data-key="open-${esc(s.name)}" aria-expanded="${on}">${on ? "Hide paints" : "Paints to use"}</button><button type="button" class="paint-btn" data-a-try="${esc(s.name)}">Try on a figure</button></div>${on ? detail(s) : ""}</article>`; };
    function draw(key) {
      const g = game(), names = Object.keys(Data.armies[g]), a = army();
      el.innerHTML = `<div class="paint-bar"><label for="paint-army">${g === "aos" ? "Age of Sigmar" : "Warhammer 40,000"} army<select id="paint-army">${names.map(n => `<option value="${esc(n)}"${n === pick[g] ? " selected" : ""}>${esc(label(n))}</option>`).join("")}</select></label></div>
        <p class="note"><b>From the lore</b> means the colors are published for that group. <b>Our idea</b> is a suggestion based on what the lore says about them. Books and editions vary, and any colors you like are right for your army.</p>
        <div class="paint-armies">${a.schemes.map(card).join("")}</div>`;
      if (key) [...el.querySelectorAll("[data-key]")].find(x => x.dataset.key === key)?.focus({preventScroll: true});
    }
    el.addEventListener("change", e => { if (e.target.id !== "paint-army") return; pick[game()] = e.target.value; open = ""; mixing = -1; ctx.save(KEY, JSON.stringify(pick)); draw(); el.querySelector("#paint-army").focus({preventScroll: true}); });
    el.addEventListener("click", e => {
      const b = e.target.closest("button"), d = b?.dataset; if (!d) return;
      if (d.aOpen) { open = open === d.aOpen ? "" : d.aOpen; mixing = -1; draw(d.key); }
      else if (d.aTry) { const a = army(), s = a.schemes.find(x => x.name === d.aTry); ctx.tryOn?.(a.figure, start => toFigure(a.figure, s, start), s.colors.map(c => [`${s.name}: ${c.area.toLowerCase()}`, c.hex])); }
      else if (d.aMix) { mixing = mixing === +d.aMix ? -1 : +d.aMix; draw(d.key); if (mixing >= 0) el.querySelector(".paint-mix").scrollIntoView?.({block: "nearest"}); }
      else if (d.aClose !== undefined) { const k = "mix-" + mixing; mixing = -1; draw(k); }
    });
    draw();
    // Follow the site's own 40K and Age of Sigmar switch.
    const sw = doc.getElementById("gaos"); let shownGame = game();
    if (sw && root.MutationObserver) new root.MutationObserver(() => { if (game() === shownGame) return; shownGame = game(); open = ""; mixing = -1; draw(); }).observe(sw, {attributes: true, attributeFilter: ["aria-pressed"]});
    const again = () => { if (open) draw(el.contains(doc.activeElement) ? doc.activeElement.dataset.key : ""); };
    return {update: again, logged: again};
  }
  const api = {KEY, METALS, toFigure, plan, mount};
  if (node) module.exports = api; else root.WHPaintArmies = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
