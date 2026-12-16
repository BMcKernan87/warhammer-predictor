#!/usr/bin/env node
/* Offline evaluation of selected frame pairs, never a game reconstruction.
 * No target label, challenge or game information enters a matcher. */
(function (root) {
"use strict";
const node = typeof module !== "undefined" && module.exports;
const {match} = node ? require("../web/game_frame_match.js") : root.WHGameFrameMatch;
const motion = node ? require("../web/game_frame_motion.js") : root.WHGameFrameMotion;
const identity = node ? require("../web/game_frame_identity.js") : root.WHGameFrameIdentity;
const {region,validBoard} = node ? require("../web/game_frame_review.js") : root.WHGameFrameReview;
const {HELD_OUT} = node ? require("../web/game_import.js") : root.WHGameImport;

const challenges = ["move","contrast","hold","camera","occlusion","duplicate","cut","return","incomplete","unoriented","substitute"];
const check = (ok, message) => { if (!ok) throw Error(message); };
const fields = (row, keys) => !!row && typeof row === "object" && !Array.isArray(row) &&
  Object.keys(row).every(key => keys.includes(key));
const normalized = (a,n) => Array.isArray(a) && a.length === n && a.every(v => Number.isFinite(v) && v >= 0 && v <= 1);
function image(frame) {
  check(fields(frame,["width","height","rgba"]) && frame.width === 240 &&
    Number.isInteger(frame.height) && frame.height >= 60 && frame.height <= 480, "Invalid frame dimensions.");
  const {width,height,rgba} = frame;
  const bytes = width*height*4;
  check(typeof rgba === "string" && rgba.length === bytes/3*4 && /^[A-Za-z0-9+/]+$/.test(rgba),
    "Expected base64 RGBA pixels.");
  return {width,height,data:node ? new Uint8ClampedArray(Buffer.from(rgba,"base64")) :
    Uint8ClampedArray.from(root.atob(rgba), c => c.charCodeAt(0))};
}

// A single inset applies to a fixed overhead view in both frames. The source
// must be on the board even if the map's orientation remains unknown.
function validInset(board,point,box) {
  return validBoard(board) && !!region(point,"normal",board) && (!box ||
    (box[0] < board[2] && box[2] > board[0] && box[1] < board[3] && box[3] > board[1]));
}
function validOther(point,other,height,board) {
  return normalized(other,2) && !!region(other,"normal",board) && identity.separated(point,other,height);
}

function evaluate(pair) {
  check(fields(pair,["id","game","challenge","orientation","previous","current","point","expected","review","board","between","identity","other"]) &&
    ["40k","aos"].includes(pair.game) && challenges.includes(pair.challenge), "Invalid system, challenge or field.");
  const {game,challenge,orientation,point,expected,review,board} = pair;
  check(normalized(point,2) && ["normal","reversed",null].includes(orientation), "Invalid click or orientation.");
  if (expected !== null) {
    check(fields(expected,["box","region"]) && ["left","centre","right"].includes(expected.region) &&
      normalized(expected.box,4) && expected.box[0] < expected.box[2] && expected.box[1] < expected.box[3],
      "Expected a labelled target and region, or null for required abstention.");
  }
  if (board !== undefined)
    check(validInset(board,point,expected?.box), "Invalid board bounds or target outside the board.");
  if (review !== undefined) {
    check(fields(review,["manual","assisted"]) && [review.manual,review.assisted].every(r =>
      fields(r,["seconds","edits"]) && Number.isFinite(r.seconds) && r.seconds > 0 && r.seconds <= 86400 &&
      Number.isInteger(r.edits) && r.edits >= 0 && r.edits <= 10000), "Invalid or incomplete review pair.");
  }
  const previous = image(pair.previous), current = image(pair.current);
  const checked = pair.identity === true;
  check(pair.identity === undefined || (checked && pair.between !== undefined), "Identity checks require an interval.");
  check(pair.other === undefined || (checked && validOther(point,pair.other,previous.height,board)),
    "Expected a separate earlier mark inside the board for an identity check.");
  let result = checked ? null : match(previous,current,point), attempted = false;
  if (pair.between !== undefined) {
    check(orientation && Array.isArray(pair.between) && pair.between.length >= 2 && pair.between.length <= 29,
      "Expected a confirmed viewpoint and 2–29 intermediate images.");
    // Validate every supplied sample even when the first comparison succeeds.
    const frames = [previous,...Array.from(pair.between,image),current];
    check(frames.every(f => f.height === previous.height), "Interval dimensions differ.");
    if (checked) {
      // A failed identity check must withhold even a convincing direct match.
      result = identity.check(frames,point,board,pair.other ?? null);
    } else if (result.point === null) {
      attempted = true;
      result = motion.recover(frames,point,board);
    }
  }
  check(result.point === null || normalized(result.point,2), "Invalid matcher output.");
  const proposal = result.point && region(result.point,orientation,board);
  let outcome;
  if (!proposal) outcome = expected ? "missed" : "withheld";
  else if (!expected) outcome = "unsafe";
  else {
    const [x,y] = result.point, [l,t,r,b] = expected.box;
    // A different unit in the same third is still a miss.
    if (x < l || x > r || y < t || y > b) outcome = "wrongTarget";
    else outcome = proposal === expected.region ? "correct" : "wrongRegion";
  }
  return {game,challenge,outcome,matched:!!result.point,review,attempted,checked,cut:result.cut};
}

const ratio = (n,d) => d ? n/d : null;
function metrics(rows) {
  const count = kind => rows.filter(r => r.outcome === kind).length;
  const correct = count("correct"), unsafe = count("unsafe"), missed = count("missed"), withheld = count("withheld");
  const wrongTarget = count("wrongTarget"), wrongRegion = count("wrongRegion");
  const proposals = correct + unsafe + wrongTarget + wrongRegion;
  const labelled = rows.length - unsafe - withheld;
  return {
    cases:rows.length, labelled, visualMatches:rows.filter(r => r.matched).length,
    proposals, abstentions:missed+withheld, correct, wrongTarget, wrongRegion, unsafe, missed, withheld,
    coverage:ratio(proposals,rows.length), labelledCoverage:ratio(proposals-unsafe,labelled),
    accuracy:ratio(correct,proposals),
    corrections:{editOrReject:proposals-correct, manualEntry:missed}
  };
}

function run(input) {
  check(fields(input,["format","version","cases"]) && input.format === "pip-frame-pairs" && input.version === 1 &&
    Array.isArray(input.cases) && input.cases.length && input.cases.length <= 100, "Expected 1–100 frame pairs, version 1.");
  const ids = new Set();
  const rows = input.cases.map((pair,i) => {
    check(typeof pair?.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(pair.id) && !ids.has(pair.id),
      "Invalid or duplicate case ID.");
    check(![...HELD_OUT].some(id => pair.id.includes(id)), "Keep reserved videos out of development.");
    ids.add(pair.id);
    try { return evaluate(pair); }
    catch (err) { throw Error("Case " + (i+1) + ". " + err.message); }
  });
  const by = key => Object.fromEntries([...new Set(rows.map(r => r[key]))].map(k =>
    [k,metrics(rows.filter(r => r[key] === k))]));
  const paired = rows.filter(r => r.review);
  const caseNumbers = {};
  rows.forEach(({outcome},i) => (caseNumbers[outcome] ??= []).push(i+1));
  const totals = mode => paired.length ? {
    seconds:paired.reduce((n,r) => n+r.review[mode].seconds,0),
    edits:paired.reduce((n,r) => n+r.review[mode].edits,0)
  } : null;
  const report = {overall:metrics(rows), byGame:by("game"), byChallenge:by("challenge"), caseNumbers,
    measuredBurden:{pairedCases:paired.length,manual:totals("manual"),assisted:totals("assisted")}};
  if (input.cases.some(pair => pair.between && !pair.identity)) {
    const r = metrics(rows.filter(row => row.attempted));
    report.motion = {attempts:r.cases,additionalHints:r.proposals,correct:r.correct,
      wrongTarget:r.wrongTarget,wrongRegion:r.wrongRegion,unsafe:r.unsafe};
  }
  const checks = rows.filter(row => row.checked);
  if (checks.length) {
    const r = metrics(checks);
    report.identity = {attempts:r.cases,cuts:checks.filter(row => row.cut).length,
      hints:r.proposals,correct:r.correct,abstentions:r.abstentions,wrongTarget:r.wrongTarget,
      wrongRegion:r.wrongRegion,unsafe:r.unsafe,missed:r.missed,withheld:r.withheld};
  }
  return report;
}

if (!node) {
  root.WHFrameBenchmark = {run,validInset,validOther};
  return;
}

function main(args) {
  const fs = require("node:fs");
  const synthetic = args.length === 1 && args[0] === "--synthetic";
  check(synthetic || args.length === 2 && args[0] === "--labels",
    "Use --synthetic or --labels <local.json>.");
  let input;
  if (synthetic) input = require("../tests/js/fixtures/frame_pairs.js")();
  else {
    // Keep malformed JSON excerpts, filenames and sample IDs out of logs.
    try {
      const stat = fs.statSync(args[1]);
      check(stat.isFile() && stat.size <= 32*1024*1024, "Invalid file.");
      input = JSON.parse(fs.readFileSync(args[1],"utf8"));
    } catch { throw Error("Expected a local JSON file up to 32 MiB."); }
  }
  return {sample:synthetic ? "synthetic" : "private", ...run(input)};
}

module.exports = {run,main};
if (require.main === module) {
  try { console.log(JSON.stringify(main(process.argv.slice(2)),null,2)); }
  catch (err) { console.error(err.message); process.exitCode = 1; }
}
})(typeof globalThis !== "undefined" ? globalThis : this);
