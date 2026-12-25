// The army a pasted list names on its own header line.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {detect, change, headers} = require("../../web/army_detect.js");
const ARMIES = ["Orks", "Necrons", "T'au Empire", "Space Marines", "Blood Angels", "Chaos Space Marines", "Aeldari", "Soulblight Gravelords"], CH = ["Blood Angels"];
const d = t => detect(t, ARMIES, CH);

test("reads the header line of the common exports", () => {
  assert.equal(d("My list (1995 points)\nNecrons\nStrike Force (2000 points)\nAwakened Dynasty\n\nCHARACTERS\nPlasmancer (55 points)"), "Necrons");
  assert.equal(d("+++++++\n+ FACTION KEYWORD: Xenos - Necrons\n+ DETACHMENT: Awakened Dynasty\n+++++++\n\nChar1: 1x Plasmancer (55 pts)"), "Necrons");
  assert.equal(d("+ FACTION KEYWORD: Imperium - Adeptus Astartes - Blood Angels"), "Blood Angels");
  assert.equal(d("Red (2000 points)\nSpace Marines\nBlood Angels\nLiberator Assault Group\nCHARACTERS"), "Blood Angels", "a chapter beats the general name");
  assert.equal(d("T’au Empire (1,990 points)"), "T'au Empire");
  assert.equal(d("Soulblight Gravelords — Bacchanal of Blood\nRegiment 1"), "Soulblight Gravelords");
});
test("a title, a unit line or a list without a header names nothing", () => {
  assert.equal(d("Beating Necrons at home\n10 Boyz\nNecrons"), "");
  assert.equal(d("CHARACTERS\nNecrons"), "");
  assert.equal(d("• Necrons\n5x Nobz"), "");
  assert.equal(d(""), "");
  assert.deepEqual(headers("Orks\n10 Boyz\nWarboss"), ["Orks"]);
});
test("a change is offered only when the army differs", () => {
  assert.equal(change("Necrons\n10 Immortals", "Orks", ARMIES, CH), "Necrons");
  assert.equal(change("Necrons\n10 Immortals", "Necrons", ARMIES, CH), "");
  assert.equal(change("Space Marines\nGladius Task Force", "Blood Angels", ARMIES, CH), "", "the chosen chapter stays");
  assert.equal(change("10 Boyz", "Orks", ARMIES, CH), "");
});
