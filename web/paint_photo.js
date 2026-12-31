/* Match a photo: tap a spot, read its color, and see how to mix it. The photo is read in the page and never
 * stored or sent. Exposes WHPaintPhoto. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const Mix = node ? require("./paint_mix.js") : root.WHPaintMix;
  const SIDE = 1100;
  const enc = v => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)); };
  const toHex = lin => "#" + lin.map(v => enc(v).toString(16).padStart(2, "0")).join("");
  // Average light over a small round spot, so one noisy pixel does not decide. data is RGBA bytes.
  function sample(data, width, height, x, y, radius = 4) {
    const sum = [0, 0, 0]; let n = 0;
    for (let j = -radius; j <= radius; j++) for (let i = -radius; i <= radius; i++) {
      const px = Math.round(x) + i, py = Math.round(y) + j; if (i * i + j * j > radius * radius || px < 0 || py < 0 || px >= width || py >= height) continue;
      const at = (py * width + px) * 4, lin = Mix.toLinear("#" + [0, 1, 2].map(k => data[at + k].toString(16).padStart(2, "0")).join(""));
      for (let k = 0; k < 3; k++) sum[k] += lin[k]; n++;
    }
    return n ? sum.map(v => v / n) : null;
  }
  // How much to scale each channel so a spot that should be white becomes a clean white. Null when it is too dark to judge.
  const whiteGain = lin => !lin || Math.max(...lin) < .08 || Math.min(...lin) < .02 ? null : lin.map(v => .88 / v);
  const correct = (lin, gain) => gain ? lin.map((v, i) => Math.min(1, v * gain[i])) : lin;
  function mount(el, ctx) {
    el.innerHTML = `<div class="card"><h3>Match a color from a photo</h3>
      <p class="note">Open a photo of a model or box art, then tap the color you want. The photo stays on this device and is not saved.</p>
      <div class="paint-bar"><label class="paint-btn paint-file" for="paint-photo">Choose a photo<input type="file" id="paint-photo" accept="image/*"></label>
        <button type="button" class="paint-btn" data-photo-white aria-pressed="false" hidden>Correct the light</button><button type="button" class="paint-btn" data-photo-reset hidden>Remove correction</button></div>
      <p class="src" role="status" id="paint-photo-msg"></p>
      <div class="paint-photo" hidden><canvas tabindex="0" role="img" aria-label="Your photo. Use the arrow keys to move the spot."></canvas><i class="paint-spot"></i></div>
      <div class="paint-photo-out"></div></div>`;
    const $ = q => el.querySelector(q), canvas = $("canvas"), msg = $("#paint-photo-msg"), white = $("[data-photo-white]"), reset = $("[data-photo-reset]");
    let pixels = null, spot = null, gain = null, picking = false, turn = 0;
    const say = t => { msg.textContent = t; };
    const setPicking = on => { picking = on; white.setAttribute("aria-pressed", String(on)); };
    async function result() {
      if (!pixels || !spot) return;
      const lin = correct(sample(pixels.data, pixels.width, pixels.height, spot.x, spot.y), gain), hex = toHex(lin), my = ++turn;
      $(".paint-photo-out").innerHTML = `<h3>Make this color</h3>${ctx.ways({hex, name: "Color from a photo"})}<div class="paint-near"></div>`;
      await ctx.loadList(); if (my !== turn) return;
      const near = Mix.nearest(hex, [...ctx.catalog.values()].filter(p => p.kind === "paint"), 12).filter((p, i, all) => all.findIndex(o => o.name === p.name) === i).slice(0, 4);
      $(".paint-near").innerHTML = `<h4>Nearest single paints, any brand</h4><ul class="paint-names paint-added">${near.map(p => `<li><i style="background:${p.hex}"></i><span><b>${ctx.esc(p.name)}</b><span class="src">${ctx.esc(p.brand)} · ${p.match.toLowerCase()}</span></span></li>`).join("")}</ul>`;
    }
    function place(x, y) {
      spot = {x: Math.min(pixels.width - 1, Math.max(0, x)), y: Math.min(pixels.height - 1, Math.max(0, y))};
      const dot = $(".paint-spot"); dot.style.left = spot.x / pixels.width * 100 + "%"; dot.style.top = spot.y / pixels.height * 100 + "%"; dot.hidden = false;
    }
    async function load(file) {
      if (!file) return; say("Opening the photo…");
      const url = root.URL.createObjectURL(file);
      try {
        const img = new root.Image(); img.src = url; await img.decode();
        const k = Math.min(1, SIDE / Math.max(img.naturalWidth, img.naturalHeight)); canvas.width = Math.max(1, Math.round(img.naturalWidth * k)); canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
        const g = canvas.getContext("2d", {willReadFrequently: true}); g.drawImage(img, 0, 0, canvas.width, canvas.height); pixels = g.getImageData(0, 0, canvas.width, canvas.height);
        gain = null; spot = null; turn++; setPicking(false); reset.hidden = true; white.hidden = false; $(".paint-photo").hidden = false; $(".paint-spot").hidden = true; $(".paint-photo-out").innerHTML = "";
        say("Tap a color. For a truer match, first tap Correct the light, then something that should be white.");
      } catch { say("That photo could not be opened. Try a JPEG or PNG, or take a screenshot of it."); }
      finally { root.URL.revokeObjectURL(url); }
    }
    $("#paint-photo").addEventListener("change", e => { load(e.target.files[0]); e.target.value = ""; });
    canvas.addEventListener("click", e => {
      if (!pixels) return;
      const box = canvas.getBoundingClientRect(), x = (e.clientX - box.left) / box.width * pixels.width, y = (e.clientY - box.top) / box.height * pixels.height;
      if (picking) {
        const g = whiteGain(sample(pixels.data, pixels.width, pixels.height, x, y, 6)); if (!g) return say("That spot is too dark or too strongly colored to stand for white. Try another.");
        gain = g; setPicking(false); reset.hidden = false; say("Light corrected. Now tap the color you want."); if (spot) result(); return;
      }
      place(x, y); say("Tap another spot to compare. Highlights and shadows shift the color, so aim for a flat, evenly lit area."); result();
    });
    let later = 0;
    canvas.addEventListener("keydown", e => {
      const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key]; if (!d || !pixels) return;
      e.preventDefault(); const s = spot || {x: pixels.width / 2, y: pixels.height / 2}, n = e.shiftKey ? 30 : 6; place(s.x + d[0] * n, s.y + d[1] * n); root.clearTimeout(later); later = root.setTimeout(result, 250);
    });
    white.addEventListener("click", () => { setPicking(!picking); say(picking ? "Tap something in the photo that should be white or very light grey." : "Tap a color."); });
    reset.addEventListener("click", () => { gain = null; reset.hidden = true; say("Correction removed."); result(); });
    return {};
  }
  const api = {sample, whiteGain, correct, toHex, mount};
  if (node) module.exports = api; else root.WHPaintPhoto = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
