/* Mission exercises where killing is the worse scoring choice (phase 2 R3,
 * review item 9). Every number is stated in the scene: these are hypothetical
 * expected-value checks, not calculations from your lists. 40K cases follow
 * its scoring window (primary at the end of each player's Command phase from
 * round 2), so a marker taken now must survive their turn. AoS cases follow
 * end-of-turn scoring and the priority roll (a double turn doubles what a
 * surviving scorer earns). Called from WHPractice.cases. Exposes WHMissionCases. */
(function (root) {
  "use strict";
  const pct = x => Math.round(x * 100) + "%";
  const pick = (units, re, fallback) => (units || []).map(u => u && u.name).find(n => n && re.test(n)) || fallback;
  const best = (a, b) => (Math.abs(a - b) < 1e-9 ? 2 : a > b ? 0 : 1);
  const SOURCE40 = "Exercise numbers are stated in the scene. Scoring window: 40K primary scores at the end of each player's Command phase from round 2.";
  const SOURCEA = "Exercise numbers are stated in the scene. AoS scores at the end of each turn; the priority roll decides who takes the next turn.";
  // [kill chance, survive chance, VP at stake]
  const V40 = [[0.5, 0.8, 5], [0.9, 0.4, 5], [0.6, 0.6, 5]];
  const VA = [[0.5, 2, 1], [0.75, 2, 2], [0.5, 2, 2]];
  function add(c, push) {
    if (!c || !push) return;
    if (c.game === "40k") {
      const hammer = pick(c.own, /Meganobz|Skorpekh|Lychguard|Nobz|Wraiths|Destroyer/i, "Your melee unit");
      const scorer = pick(c.enemy, /Immortals|Warriors|Boyz|Gretchin|Intercessors|Troops|Battleline/i, "their scoring unit");
      V40.forEach(([kill, survive, vp], v) => {
        const deny = kill * vp, take = survive * vp, answer = best(deny, take);
        push("Scoring", "Kill the scorer or take the marker?",
          "Round 3, your Movement phase. " + hammer + " can either charge " + scorer + ", which holds a marker worth " + vp +
          " VP to them in their next Command phase, or move onto an empty marker worth " + vp + " VP to you in your next Command phase. " +
          "Charging: " + pct(kill) + " chance to destroy " + scorer + " before it scores. Marker: " + pct(survive) +
          " chance " + hammer + " still holds it after their turn. Count only these two scoring windows.",
          "Which play is worth more on average?",
          ["Charge the scorer", "Take the empty marker", "Equal on average"], answer === 0 ? 0 : answer === 1 ? 1 : 2,
          "Charging denies " + pct(kill) + " × " + vp + " = " + +deny.toFixed(2) + " VP. The marker earns " + pct(survive) + " × " + vp + " = " + +take.toFixed(2) + " VP." +
          (answer === 1 ? " Killing is the worse scoring choice here." : answer === 0 ? " Here the kill is worth more." : " They tie, so pick the play that leaves the better position."),
          "A marker you take now must survive their whole turn before it scores. Ask who can reach it.", v, SOURCE40,
          {grade: "exact", mission: true});
      });
    } else if (c.game === "aos") {
      const fast = pick(c.own, /Gore.gruntas|Blood Knights|Brutes|Vargheists/i, "Your fast unit");
      const holder = pick(c.enemy, /Skeletons|Ardboyz|Grave Guard|Deadwalker|Liberators|Stabbas/i, "their holding unit");
      VA.forEach(([kill, vp, turns], v) => {
        const deny = kill * vp * turns, take = vp, answer = best(deny, take);
        push("Scoring", "Kill the holder or score now?",
          "End of your movement. " + fast + " can either charge " + holder + ", which holds an objective worth " + vp +
          " VP to them at the end of each of their turns, or stand on an open objective worth " + vp + " VP to you at the end of this turn, certain. " +
          "Charging: " + pct(kill) + " chance to destroy " + holder + ". " +
          (turns === 2 ? "Assume they win the priority roll and take the next two turns in a row." : "Assume they take one turn before you act again.") +
          " Count only those scoring turns.",
          "Which play is worth more on average?",
          ["Charge the holder", "Score the open objective", "Equal on average"], answer,
          "Charging denies " + pct(kill) + " × " + vp + " VP × " + turns + " turn" + (turns === 2 ? "s" : "") + " = " + +deny.toFixed(2) +
          " VP. Scoring now is " + take + " VP." + (answer === 1 ? " Killing is the worse scoring choice here." : answer === 0 ? " The priority roll makes the kill worth more." : " They tie, so pick the play that leaves the better position."),
          "Before the priority roll, ask what a double turn does to each objective.", v, SOURCEA,
          {grade: "exact", mission: true});
      });
    }
  }
  const api = {add, V40, VA};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHMissionCases = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
