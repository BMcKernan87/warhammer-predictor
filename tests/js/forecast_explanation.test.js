"use strict";
const {test} = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
const html = fs.readFileSync(path.resolve(__dirname, "../../web/index.html"), "utf8");
const ctx = vm.createContext({esc: String, pct: x => Math.round(x * 100) + "%"});
function load(fn) {
  const start = html.indexOf("function " + fn + "(");
  assert.ok(start >= 0);
  vm.runInContext(html.slice(start, html.indexOf("\n}", start) + 2), ctx);
}
test("forecast bands distinguish winner accuracy from calibration and leave empty bins open", () => {
  load("calibrationRows");
  const row = b => ctx.calibrationRows("German", [{band: "0.70-1.00", ...b}]);
  assert.match(row({n: 100, mean_pred: .9, accuracy: .6}), /30.0 pts overconfident/);
  assert.match(row({n: 10, accuracy: .8}), /Mean unavailable · small sample/);
  assert.match(row({n: 0, accuracy: null}), /No observation/);
  assert.match(ctx.calibrationRows("World"), /Calibration unknown/);
  assert.doesNotMatch(html, /percentages are well calibrated/);
});
