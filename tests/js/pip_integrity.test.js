const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const web=path.join(__dirname,"../../web");
const read=p=>fs.readFileSync(path.join(web,p),"utf8");
const html=read("index.html");
const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
for(const [,attrs,body] of scripts){
  const src=attrs.match(/\bsrc="([^"]+)"/);
  if(src&&!/^https?:/.test(src[1])) new vm.Script(read(src[1]),{filename:src[1]});
  if(!src)new vm.Script(body,{filename:"index.html inline"});
}
// Run the real inline prompt builders without booting the browser.
const inline=scripts.find(([,attrs])=>!attrs.trim())[2];
const bootAt=inline.lastIndexOf('window.addEventListener("hashchange", route);');
assert.ok(bootAt>0);
const ctx=vm.createContext({console,WHArmyLimits:require("../../web/army_limits.js"),PipEvidence:require("../../web/evidence.js"),WHTactics:require("../../web/tactics.js"),WHRulesInPlay:require("../../web/rules_in_play.js"),WHArmyBreakdown:require("../../web/army_breakdown.js"),WHArmyProfile:require("../../web/army_profile.js"),ListParse:require("../../web/listparse.js"),UR:{},WORLD_CHECK:{},META_SYNC:{},GROUND_RULES:"RULES",document:{querySelector:()=>({checked:true,value:"",querySelectorAll:()=>[]})},worldForecast:()=>null,urBoth:async()=>null,urCompositionText:()=>"",urKeyMaths:()=>null,urMathsText:()=>"",missionBlock:()=>"MISSION",coreRules:()=>"CORE",metaBrief:()=>"LEAK_META",kteBrief:()=>"LEAK_SCOUTING"});
vm.runInContext(inline.slice(0,bootAt),ctx);
vm.runInContext('D={factions:{},framework:{principles:[]}}; rulesFor=async()=>({units:[]}); armyRulesBrief=()=>""; referenceExamples=()=>"LEAK_REFERENCE";',ctx);
const s={fa:"Orks",fb:"Necrons",da:"",db:"",ma:"",mb:"",ft:"",lay:"",la:"Boyz",lb:"Warriors",benchmark:true};
async function run(){
  for(const method of ["gamePlanPrompt","coachPrompt"]){
    ctx.setup=s;
    const blind=await vm.runInContext(method+"(setup)",ctx);
    assert.match(blind,/PIP BENCHMARK MODE:/);
    assert.match(blind,/PREGAME EVIDENCE CONTRACT pip-tactical-22/);
    assert.doesNotMatch(blind,/LEAK_(REFERENCE|META|SCOUTING)/);
    assert.match(blind,/TACTICAL DECISION CONTRACT/);
    assert.match(blind,/First-turn branches: A and B/);
    assert.match(blind,/RULES IN PLAY \(computed by the page/,"rules-in-play facts are rules, so they stay in benchmark mode");
    assert.match(blind,/PRECISION EXPOSURE/);assert.match(blind,/OPENING TEMPO: not computed/);
    assert.match(blind,/ARMY BREAKDOWN \(computed by the page/,"army-breakdown facts are maths from the lists, so they stay in benchmark mode");
    assert.match(blind,/OBJECTIVES IN REACH: not computed/);
    ctx.setup={...s,benchmark:false};
    const regular=await vm.runInContext(method+"(setup)",ctx);
    assert.match(regular,/LEAK_REFERENCE/);assert.match(regular,/LEAK_META/);assert.match(regular,/LEAK_SCOUTING/);
  }
  // "How this list functions": the identity field is in the schema, and each list's matchup-independent profile reaches Pip
  assert.match(vm.runInContext("GP_SCHEMA",ctx),/"identity":\{"summary":/);
  ctx.FIX=require("./fixtures/ab_roster.js");
  vm.runInContext('MATCH={a:{found:FIX.A.found.map(e=>({...e,wargear:[]}))},b:{found:[{unit:FIX.boyz,models:20,wargear:[]}]}}; urLoadout=FIX.loadout; unitBrief=()=>"";',ctx);
  ctx.setup={...s,benchmark:true};
  const prof=await vm.runInContext("gamePlanPrompt(setup)",ctx);
  assert.match(prof,/LIST PROFILE: Orks \(Army A\)/);assert.match(prof,/LIST PROFILE: Necrons \(Army B\)/);
  assert.match(prof,/Do not mention the opponent there/);assert.match(prof,/"identity" is how each list functions in any matchup/);
  assert.match(vm.runInContext("coachPrompt.toString()",ctx),/\$\{apPrompt\(s\)\}/,"the full analysis gets the same profiles");
  vm.runInContext('MATCH={a:{found:[]},b:{found:[]}}',ctx);
  assert.equal(vm.runInContext('canLead({unit:{leads:["Meganobz"]}},{unit:{name:"Nobz"}})',ctx),false);
  assert.equal(vm.runInContext('canLead({unit:{leads:["Meganobz"]}},{unit:{name:"Meganobz"}})',ctx),true);
  const slot=vm.runInContext('(()=>{const B={unit:{name:"Boyz"},role:"bodyguard",group:1}; const L={unit:{name:"Warboss",leads:["Boyz"]},role:"leader",group:1}; const L2={unit:{name:"Warboss 2",leads:["Boyz"]}}; const S={unit:{name:"Support",leads:["Boyz"],abilities:[{name:"Support"}]}}; const m={found:[B,L,L2,S]}; return [canAttach(m,L2,B),canAttach(m,S,B),canAttach(m,L,B)];})()',ctx);
  assert.deepEqual(Array.from(slot),[false,true,true]);
  console.log("Browser script syntax, attachment slots and benchmark prompt isolation passed");
}
run().catch(e=>{console.error(e);process.exitCode=1;});
