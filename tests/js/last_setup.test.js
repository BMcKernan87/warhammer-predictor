// The last matchup is kept in the browser for each game system; the untouched sample is not.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const L = require("../../web/last_setup.js");
const mem = (x = {}) => ({x, getItem: k => x[k] ?? null, setItem: (k, v) => { x[k] = v; }});
const sample = {fa: "Orks", fb: "Necrons", la: "10 Boyz", lb: "10 Immortals"}, mine = {...sample, la: "20 Boyz", ma: "Take and Hold"};

test("keeps each game apart and drops the sample", () => {
  const s = mem();
  assert.equal(L.lastGame(s), "40k");
  assert.equal(L.keep(s, "40k", mine, {a: {"Nazdreg|1": "Boyz|2"}, b: {}}, "B", sample), true);
  assert.deepEqual(L.get(s, "40k").attach, {a: {"Nazdreg|1": "Boyz|2"}, b: {}});
  assert.equal(L.get(s, "40k").side, "B"); assert.equal(L.get(s, "40k").setup.la, "20 Boyz"); assert.equal(L.get(s, "aos"), null);
  L.keep(s, "aos", {...mine, fa: "Ironjawz"}, null, "A", sample);
  assert.equal(L.lastGame(s), "aos"); assert.equal(L.get(s, "40k").setup.la, "20 Boyz");
  L.keep(s, "40k", {...sample, la: "10 Boyz\n", ma: "Other"}, {}, "A", sample);
  assert.equal(L.get(s, "40k"), null, "only the sample is left"); assert.equal(L.lastGame(s), "40k");
});
test("damaged or blocked storage opens the page as new", () => {
  for (const v of ["{", "[]", '{"40k":5}', '{"40k":{"setup":{"fa":""}}}']) assert.equal(L.get(mem({[L.KEY]: v}), "40k"), null);
  assert.equal(L.get(null, "40k"), null); assert.equal(L.keep(null, "40k", mine, {}, "A", sample), false);
  assert.equal(L.keep({getItem: () => null, setItem() { throw Error("full"); }}, "40k", mine, {}, "A", sample), false);
});
