// Synthetic datasheets only. Free per-model tokens a list leaves undeclared.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const G=require("../../web/free_wargear.js");
const sheet=(name,options,points=[{models:"3 models",cost:"85"}])=>({name,options,points});
const plasma=sheet("Skorpekh Destroyers",["For every 3 models in this unit, this unit can have 1 Plasmacyte."]);
const shrine=sheet("Dire Avengers",["For every 5 models in this unit, it can have 1 Aspect Shrine token."]);
test("reads the per-model token options from datasheet text",()=>{
  assert.deepEqual(G.tokens(plasma),[{item:"Plasmacyte",every:3,per:1,cost:0}]);
  assert.deepEqual(G.tokens(shrine),[{item:"Aspect Shrine token",every:5,per:1,cost:0}]);
  assert.deepEqual(G.tokens(sheet("Other",["Any number of models can each have their claws replaced with whip coils."])),[]);
  assert.deepEqual(G.tokens({}),[]);
});
test("notes free tokens that are missing or short, and nothing once declared",()=>{
  assert.deepEqual(G.undeclared([{unit:plasma,models:3,wargear:["3x Skorpekh Hyperphase Weapons"]}]),
    ["Skorpekh Destroyers: 1 Plasmacyte allowed at no points cost (1 per 3 models), none declared"]);
  assert.deepEqual(G.undeclared([{unit:plasma,models:6,wargear:["1x Plasmacyte"]}]),
    ["Skorpekh Destroyers: 2 Plasmacytes allowed at no points cost (1 per 3 models), 1 declared"]);
  assert.deepEqual(G.undeclared([{unit:plasma,models:3,wargear:["1x Plasmacyte"]}]),[]);
  assert.deepEqual(G.undeclared([{unit:shrine,models:10,wargear:["2x Aspect Shrine token"]}]),[]);
  assert.deepEqual(G.undeclared([{unit:shrine,models:4,wargear:[]}]),[]); // too few models for one
  assert.deepEqual(G.undeclared([{unit:plasma,models:null,wargear:[]}]),[]);
});
test("a token with a points cost is not called free",()=>{
  const paid=sheet("Paid",["For every 3 models in this unit, this unit can have 1 Plasmacyte."],
    [{models:"3 models",cost:"85"},{models:"per Plasmacyte",cost:"5"}]);
  assert.equal(G.tokens(paid)[0].cost,5);
  assert.deepEqual(G.undeclared([{unit:paid,models:3,wargear:[]}]),[]);
});
