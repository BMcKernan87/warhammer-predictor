/* "Test this trade" (burndown 27): takes a suggested answer to an enemy unit into the attack calculator and says what the page's
 * average leaves out: where the attacker is, whether it can see the target and whether it gets there. check() is pure.
 * Distances are measured between the closest models. Nothing here feeds the matchup forecast. Exposes WHTradeTest. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const pct = v => v > 0 && v < .01 ? "under 1%" : Math.round(v * 100) + "%", r1 = v => Math.round(v * 10) / 10;
  const p2d6 = need => { if (need <= 2) return 1; if (need > 12) return 0; let c = 0; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= need) c++; return c / 36; };
  // Both calculators keep the original choices and resolve only the in-range subset.
  // The distance entered is before moving. Assume a clear move directly towards the target.
  function shot(t, attacker, target, mode, profiles, sel) {
    const pair = [attacker.name, target.name, mode].join("|");
    const measured = t && (!t.pair || t.pair === pair) && t.dist != null && t.dist !== "" && Number.isFinite(+t.dist) && +t.dist >= 0;
    const distance = measured && mode === "ranged" && attacker.move != null ? Math.max(0, +t.dist - attacker.move) : null;
    const weapons = profiles.filter(p => +sel[p.key] > 0);
    const excluded = weapons.filter(p => distance != null && (!p.range || p.range + 1e-9 < distance));
    const active = {...sel};
    for (const p of excluded) active[p.key] = 0;
    return {sel: active, distance, excluded, included: weapons.filter(p => active[p.key] > 0)};
  }
  /* o: {mode: "ranged"|"melee", game, move, range (longest selected weapon), dist (null = not entered), sees ("yes"|"no"|""), share}
   * -> {activation, missing: [text], blocked: text|null, need: text, p: chance it is delivered (null = unknown)} */
  function check(o) {
    const melee = o.mode === "melee", er = o.game === "aos" ? .5 : 0, dist = Number.isFinite(o.dist) ? o.dist : null, missing = [];
    const activation = melee ? `One activation: a full ${o.move ?? "?"}" move, then a charge, then every selected weapon fights.` : `One activation: up to a ${o.move ?? "?"}" move, then the selected weapons in range shoot.`;
    if (dist == null) missing.push("the distance between the two units");
    if (!melee && !o.sees) missing.push("whether it can see the target");
    if (o.move == null) missing.push("the attacker’s Move");
    let blocked = null, need = "", p = null;
    if (melee) {
      if (dist == null || o.move == null) need = `It has to be within ${o.move == null ? "its Move and a 12\" charge" : o.move + 12 + er + '"'} of the target, with a clear way in.`;
      else { const roll = Math.max(0, Math.ceil(dist - o.move - er - 1e-9)); p = p2d6(roll);
        if (!p) { blocked = `${r1(dist)}" away is out of reach: after a ${o.move}" move the charge would need ${roll}.`; } else need = roll <= 2 ? "The charge gets there on any roll, if the way in is clear." : `The charge needs ${roll} or more on 2D6, which works ${pct(p)} of the time.`; }
    } else if (!o.range) blocked = "No ranged weapon is selected.";
    else {
      if (dist == null || o.move == null) need = `Its longest selected weapon reaches ${o.range}", so it has to end its move within that and see the target.`;
      else if (dist > o.range + o.move + 1e-9) blocked = `${r1(dist)}" away is out of reach: a ${o.move}" move and a ${o.range}" range reach ${o.range + o.move}".`;
      else need = dist > o.range ? `It has to move ${r1(dist - o.range)}" closer to be in range, and end somewhere it can see the target.` : "The longest weapon is in range from where it stands.";
      if (o.sees === "no") blocked = "It can’t see the target from there, so this attack doesn’t happen unless it moves to a place with a clear line.";
      if (!blocked && dist != null && o.sees === "yes") p = 1;
    }
    if (blocked) p = 0;
    return {activation, missing, blocked, need, p, delivered: p == null || o.share == null ? null : p * o.share};
  }
  const mean = R => { const x = R && R.status === "ok" ? R.full || R.withBuffs || R.base : null; return x && x.wounds ? {share: Math.min(1, x.expectedDamage / x.wounds), kill: x.pDestroy} : null; };
  /* host: element. v: {names: {att, tgt}, mode, game, move, range, result, cover}; t: {dist, sees}; on(change) */
  function render(host, v, t, on) {
    const M = mean(v.result), c = check({mode: v.mode, game: v.game, move: v.move, range: v.range, dist: t.dist === "" || t.dist == null ? null : +t.dist, sees: t.sees, share: M ? M.share : null}), melee = v.mode === "melee";
    const describe = p => `${p.name} (${p.range ? p.range + '"' : "unknown range"})`;
    const details = v.shot?.distance != null ? `<p>After moving to ${r1(v.shot.distance)}" away, ${v.shot.included.length ? "counting " + esc(v.shot.included.map(describe).join(", ")) : "no selected weapon reaches the target"}.
      ${v.shot.excluded.length ? `Excluded for insufficient or unknown range — ${esc(v.shot.excluded.map(describe).join(", "))}.` : ""}</p>` : "";
    host.innerHTML = `<div class="pip-note"><p><b>Test this trade</b> · ${esc(v.names.att)} into ${esc(v.names.tgt)}, ${melee ? "in melee" : "shooting"} <button type="button" class="lnk" data-tr="close">Close</button></p>
      <p class="src">${esc(c.activation)}</p>
      <div class="pip-fields"><label>Inches apart, closest models<input type="number" inputmode="decimal" min="0" max="90" step="0.5" data-tr="dist" value="${esc(t.dist ?? "")}" placeholder="Not measured"></label>
      ${melee ? "" : `<label>Can it see the target?<select data-tr="sees">${[["", "Not checked"], ["yes", "Yes, from where it shoots"], ["no", "No"]].map(([k, l]) => `<option value="${k}"${(t.sees || "") === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>`}
      ${v.cover == null || melee && v.game === "40k" ? "" : `<label class="chk"><input type="checkbox" data-tr="cover"${v.cover ? " checked" : ""}> The target has cover</label>`}</div>
      <div role="status">${c.blocked ? `<p class="miss"><b>This trade doesn’t work as set:</b> ${esc(c.blocked)}</p>` : `<p><b>What could spoil it:</b> ${esc(c.need)}</p>`}
      ${c.missing.length ? `<p class="miss">Still unknown: ${esc(c.missing.join(" and "))}.</p>` : ""}
      ${details}
      ${M && !c.blocked ? `<p>If it happens: ${pct(M.share)} of the target’s wounds on average${M.kill != null ? `, ${pct(M.kill)} to destroy it` : ""}.${c.delivered != null && c.p < 1 ? ` Counting the chance it gets there: ${pct(c.delivered)}.` : ""}</p>` : ""}</div>
      <p class="src">Buffs, debuffs and weapon counts below change these odds. The matchup percentage on the setup page does not use them.</p></div>`;
    host.hidden = false;
    host.onchange = e => { const k = e.target.dataset.tr; if (k) on(k, e.target.type === "checkbox" ? e.target.checked : e.target.value); };
    host.onclick = e => { if (e.target.dataset?.tr === "close") on("close"); };
  }
  const api = {check, mean, render, shot};
  if (node) module.exports = api; else root.WHTradeTest = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
