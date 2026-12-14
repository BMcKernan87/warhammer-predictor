/* Compare two revealed formations at one source marker. Base counts alone
 * establish neither eligibility to contest nor the recorded owner. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  function compare(scene,foeId,objectiveId) {
    const screen = node ? require("./game_screen.js") : root.WHGameScreen;
    const models = node ? require("./game_models.js") : root.WHGameModels;
    const pair = screen.pair(scene,foeId);
    if (!pair || pair.reason) return pair;
    const own = scene.own, foe = scene.foes.find(u => u.unitId === foeId);
    const marker = u => Array.isArray(u.objectives) && u.objectives.filter(o => o?.id === objectiveId);
    const a = marker(own), b = marker(foe);
    if (a.length !== 1 || b.length !== 1 || typeof objectiveId !== "string") return null;
    const first = models.lesson(own,objectiveId), second = models.lesson(foe,objectiveId);
    if (!first || !second || !a[0].pos.every((x,i) => x === b[0].pos[i])) return null;
    for (const lesson of [first,second]) {
      const unknown = lesson.rows.find(row => row.inRange === null);
      if (unknown) return {reason:unknown.reason};
    }
    function measure(lesson,discs) {
      // Both readers preserve placement order and skip dead models. Break
      // equal edge gaps (including marker overlap) by lowest badge number.
      const rows = lesson.rows.map((row,i) => ({...discs[i],...row}));
      const nearest = rows.reduce((a,b) => a.gap <= b.gap ? a : b);
      const count = rows.filter(row => row.inRange).length;
      return {rows,nearest,count,after:count - Number(nearest.inRange)};
    }
    return {game:own.game,objective:a[0],radius:first.radius,markerRadius:first.markerRadius,
      own:measure(first,pair.friends),foe:measure(second,pair.enemies)};
  }
  if (node) module.exports = {compare};
  else root.WHGamePressure = {compare};
})(typeof globalThis !== "undefined" ? globalThis : this);
