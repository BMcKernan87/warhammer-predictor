// The Scenario sub-tab (scenario.js, WHScenario) and the practice-case contract (scenario_contract.js) are loaded on
// the same page. Until 2026-12-22 both set window.WHScenario, so the contract (loaded later) replaced the sub-tab's
// module and the sub-tab never opened ("WHScenario.mount is not a function"). Run: node tests/js/scenario_globals.test.js
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const web=path.join(__dirname,"../../web"),html=fs.readFileSync(path.join(web,"index.html"),"utf8");
const order=[...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m=>m[1]);
const iS=order.indexOf("scenario.js"),iC=order.indexOf("scenario_contract.js");
assert.ok(iS>=0&&iC>=0,"both scripts are on the page");
const ctx={console};ctx.globalThis=ctx;ctx.window=ctx;ctx.self=ctx;vm.createContext(ctx);
for(const f of [order[Math.min(iS,iC)],order[Math.max(iS,iC)]])vm.runInContext(fs.readFileSync(path.join(web,f),"utf8"),ctx,{filename:f});
assert.equal(typeof ctx.WHScenario.mount,"function","the Scenario sub-tab keeps its module");
assert.equal(typeof ctx.WHScenario.run,"function");
assert.ok(ctx.WHScenarioContract&&ctx.WHScenarioContract!==ctx.WHScenario,"the contract has its own global");
// every page script that reads the contract uses the new name
for(const f of ["practice.js","game_course.js","game_course_view.js"])assert.ok(!/root\.WHScenario\b/.test(fs.readFileSync(path.join(web,f),"utf8")),f);
console.log("scenario globals: ok");
