/* Two independent losses from a single revealed unit. Never remove models
 * from the snapshot or simulate allocation, marker control or scoring. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const unresolved = {reason:"Choose two different surviving models and a recorded marker with complete geometry."};
  function compare(snapshot, objectiveId, firstId, secondId) {
    const models = node ? require("./game_models.js") : root.WHGameModels;
    if (!firstId || !secondId || firstId === secondId || !objectiveId ||
        !Array.isArray(snapshot?.objectives) || snapshot.objectives.length > 12 ||
        snapshot.objectives.filter(o => o?.id === objectiveId).length !== 1) return unresolved;
    const before = models.formation(snapshot);
    if (!before || before.reason) return before || unresolved;
    if (![firstId,secondId].every(id => before.rows.some(m => m.id === id))) return unresolved;
    // Even a base proposed for removal has to be measurable. Nothing else
    // moves, so the marker distances are shared by both alternatives.
    const lesson = models.lesson(snapshot,objectiveId);
    if (!lesson) return unresolved;
    const unknown = lesson.rows.find(row => row.inRange === null);
    if (unknown) return {reason:unknown.reason};
    const covered = lesson.rows.filter(row => row.inRange).map(row => row.id);
    function trial(id) {
      const check = models.formation(snapshot,id);
      const inRange = covered.filter(m => m !== id);
      return {id,check,coherent:check.coherent,inRange,count:inRange.length};
    }
    const first = trial(firstId), second = trial(secondId);
    let winner;
    if (!first.coherent && !second.coherent) winner = "neither";
    else if (first.coherent !== second.coherent) winner = first.coherent ? "first" : "second";
    else if (first.count === second.count) winner = "tie";
    else winner = first.count > second.count ? "first" : "second";
    return {before,lesson,covered,first,second,winner};
  }
  if (node) module.exports = {compare};
  else root.WHGameLoss = {compare};
})(typeof globalThis !== "undefined" ? globalThis : this);
