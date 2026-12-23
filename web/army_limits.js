/* The 40K formats recorded in docs/DATA.md. Keep unsupported packs and custom
 * targets explicit. Datasheet exceptions always come from the selected bundle. */
(function (root) {
  "use strict";
  const version = "40K 11th edition · April 2026";
  const sizes = {
    Incursion: {pts:1000, dp:2, enh:2, lim:2},
    "Strike Force": {pts:2000, dp:3, enh:4, lim:3}
  };
  const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  const has = (u,k) => (u.keywords || []).some(x => norm(x) === k);
  const isSupport = u => (u.abilities || []).some(a => /^support$/i.test(a.name || ""));
  function format(points, rules) {
    const edition = rules?.edition;
    const size = Object.keys(sizes).find(k => sizes[k].pts === points);
    if (!size || (edition != null && !/\b11(?:th)?\b/i.test(String(edition))))
      return {size:"Custom",pts:points,source:"Format unavailable. Check DP, enhancement and copy limits with your event pack."};
    return {size,...sizes[size],source:version + " · " + size};
  }
  function copies(u, format) {
    if (has(u,"epic hero")) return 1;
    if (!format.lim) return null;
    return (has(u,"battleline") || has(u,"dedicated transport") ? 2 : 1) * format.lim;
  }
  function attachment(b, on) {
    const text = [JSON.stringify(b.unit.abilities || []), b.unit.loadout, ...(b.unit.composition || [])].join(" ");
    const leaders = on.filter(x => !isSupport(x.unit));
    const two = /up to two leader units/i.test(text);
    const threshold = text.match(/starting strength of (\d+)/i);
    const one = text.match(/no more than one of those units is an? ([A-Za-z' -]+?) unit/i)?.[1];
    if (on.length - leaders.length > 1) return "only one Support unit is allowed";
    if (leaders.length > (two ? 2 : 1)) return "at most " + (two ? 2 : 1) + " Leader units";
    if (leaders.length > 1 && threshold && !(b.models >= +threshold[1]))
      return "the second Leader requires a starting strength of " + threshold[1];
    if (one && leaders.filter(x => norm(x.unit.name).includes(norm(one))).length > 1)
      return "only one " + one + " can lead it";
    return "";
  }
  function enhancement(e, rules) {
    const k = norm(e.enh);
    const all = rules?.enhancements || [];
    const x = all.find(x => norm(x.name) === k) || all.find(x => k.includes(norm(x.name)));
    const upgrade = !!x && /^[^.]{0,80}\bunit only\b/i.test(x.text || "");
    const named = !!x && norm(String(x.text || "").split(/model only|unit only/i)[0]).includes(norm(e.unit.name));
    return {x, upgrade, named, key:norm(x?.name || e.enh)};
  }
  function check(entries, rules, B, dets = []) {
    const issues = [], notes = [B.source], seen = new Map(), counts = new Map();
    const report = (entry,reason) => issues.push({entry,reason});
    let used = 0;
    for (const e of entries) {
      const u = e.unit, n = (counts.get(u.name) || 0) + 1, max = copies(u,B);
      counts.set(u.name,n);
      if (max && n === max+1) report(e,u.name + " exceeds the copy limit of " + max);
      if (!e.enh) continue;
      const {x,upgrade,named,key} = enhancement(e,rules);
      if (!x) {
        notes.push("Unresolved enhancement eligibility and allowance for " + e.enh);
        continue;
      }
      if (!upgrade) {
        used++;
        if (seen.has(key)) report(e,e.enh + " is already on " + seen.get(key));
        seen.set(key,u.name);
        if (!named && has(u,"epic hero")) report(e,u.name + " is an Epic Hero and can't take an enhancement");
        if (!has(u,"character") && !/upgrade/i.test(x.text || "")) report(e,e.enh + " requires a Character");
      }
      if (x.detachment && dets.length && !dets.includes(x.detachment))
        report(e,x.name + " belongs to " + x.detachment + ", which isn't selected");
    }
    if (B.enh && used > B.enh) report(null,used + " enhancements exceed the " + B.size + " allowance of " + B.enh);
    return {issues, notes, used};
  }
  function target(text, game) {
    const explicit = String(text).match(/^points limit\s*:\s*(\d[\d,]*)\s*$/im);
    const n = Number(explicit?.[1].replace(/,/g,""));
    if (Number.isSafeInteger(n) && n > 0) return n;
    if (game === "40k") {
      if (/^\s*incursion\b/im.test(text)) return sizes.Incursion.pts;
      if (/^\s*strike force\b/im.test(text)) return sizes["Strike Force"].pts;
      if (/^\s*1,?000 points\s*$/im.test(text)) return 1000;
    }
    return 2000;
  }
  function withTarget(text, points) {
    if (!Number.isSafeInteger(points) || points <= 0 || /^points limit\s*:/im.test(text)) return text;
    return text.trimEnd() + "\nPoints limit: " + points;
  }
  const api = {target, withTarget, version, sizes, format, copies, isSupport, attachment, check, enhancement};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHArmyLimits = api;
})(typeof window !== "undefined" ? window : globalThis);
