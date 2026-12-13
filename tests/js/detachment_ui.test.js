// Local synthetic rules. The UI must keep eligibility, chosen CP and effects distinct.
"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom"),fs=require("node:fs");
const UI=require("../../web/detachment_ui.js");
const aos=require("./fixtures/aos_roster.js");
function fixture(){
  const det="Bully Boyz",pay="Armed To Da Teef";
  const rules={game:"40k",faction:"Orks",detachments:[
    {name:det,dp:1,abilities:[{name:"Brawl",text:"Friendly Meganobz units’ melee attacks have [Sustained Hits 1]."}]},
    {name:"Second",dp:3,abilities:[{name:"Sprint",text:"Friendly Boyz units’ ranged attacks have [Lethal Hits]."}]}
  ],stratagems:[{name:pay,detachment:det,cp:1,phase:"Fight phase",turn:"Your turn",
    target:"One Meganobz/Nobz unit.",text:"Re-roll hit rolls of 1. If your unit is Riled Up, re-roll the hit roll."}],
    enhancements:[{name:"Crest",text:"Meganobz unit only.",cost:10,detachment:det}]};
  const entry=name=>({unit:{name,keywords:[name,"Infantry"]},models:5});
  const match={found:[{...entry("Meganobz"),enh:"Crest"},entry("Boyz"),entry("Boyz")]};
  return {game:"40k",side:"B",before:{rules,faction:"Orks",match,names:det},
    after:{rules,faction:"Orks",match,names:"Second"},
    enemy:{match:{found:[entry("Enemy"),entry("Enemy")]}}};
}
function mount(opts,api=UI){
  const dom=new JSDOM('<main></main>'),w=dom.window,host=w.document.querySelector("main");
  const control=api.mount(host,opts),el=id=>host.querySelector('[data-da="'+id+'"]');
  const set=(id,value)=>{el(id).value=value;el(id).dispatchEvent(new w.Event("change",{bubbles:true}));};
  return {w,host,el,set,control};
}
test("live conditions, attached price checks, deployment effects, group eligibility, payment and reset",()=>{
  const opts=fixture(),before=JSON.stringify(opts);
  const {w,host,el,set,control}=mount(opts);
  try{
    assert.match(host.textContent,/Army B/);
    assert.match(host.textContent,/10 upgrade pts/);
    assert.match(host.textContent,/Requires Bully Boyz/);
    assert.match(host.textContent,/Boyz #2/);
    assert.equal(el("target").options.length,2);
    assert.equal(el("cp").value,"");
    assert.equal(control.read().before.rows[0].conditional.length,1);
    set("mode","melee");set("phase","Fight");set("turn","Your turn");
    set("target","0");set("riled","yes");set("group0","G1");
    assert.equal(control.read().before.groups[0].mods.sustained,1);
    assert.match(host.querySelector("[data-da-diff]").textContent,/Brawl/);
    assert.match(host.querySelector("[data-da-diff]").textContent,/Lost/);
    const pay=host.querySelector('input[data-spend="0"]');
    pay.click();set("cp","0");
    assert.equal(control.read().before.groups[0].mods.rerollHits,undefined);
    assert.match(host.textContent,/Short by 1 CP/);
    set("cp","1");
    const r=control.read().before;
    assert.equal(r.cpRemaining,0);
    assert.equal(r.groups[0].mods.rerollHits,"all");
    assert.equal(r.groups[1].mods.rerollHits,undefined);
    assert.match(control.brief(),/"cp":1/);
    set("group0","G2");
    assert.match(host.querySelector('[data-payment="0"]').textContent,/Excluded/);
    assert.equal(control.read().before.groups[0].mods.rerollHits,undefined);
    host.querySelector("[data-da-reset]").click();
    assert.equal(el("cp").value,"");
    assert.equal(pay.checked,false);
    assert.equal(control.read().before.rows[0].conditional.length,1);
    assert.equal(before,JSON.stringify(opts));
  }finally{w.close();}
});
test("AoS uses formation gates and omits detachment CP and DP",()=>{
  const {w,host,el,set,control}=mount({game:"aos",side:"A",before:{match:aos.A,rules:aos.rulesA,names:"Night Riders"}});
  try{
    assert.equal(el("cp"),null);
    assert.doesNotMatch(host.textContent,/ DP|stratagem/);
    assert.match(host.textContent,/Formation check/);
    assert.ok(control.read().before.rows[0].conditional.length);
    set("mode","melee");set("charged","yes");
    assert.ok(control.read().before.rows[0].available.some(x=>/Knight/.test(x)));
    assert.doesNotMatch(control.brief(),/ DP|upgrade pts/);
  }finally{w.close();}
});
test("browser export, safe display, bounded brief and benchmark exclusion",()=>{
  const {window:w}=new JSDOM("<main></main>",{runScripts:"outside-only"});
  try{
    for(const file of ["rules_in_play","detachment_audit","detachment_ui"])w.eval(fs.readFileSync(require.resolve("../../web/"+file+".js"),"utf8"));
    const api=w.WHDetachmentUI,host=w.document.querySelector("main"),opts=fixture();
    opts.before.match.found[0].unit.name="<img src=x>";
    opts.before.match.found[0].line="PRIVATE-ENTRY";
    opts.context={memo:"PRIVATE-CONTEXT",notes:"PRIVATE-NOTES"};
    opts.after.names="Unknown<img src=y>"+"x".repeat(3000);
    api.mount(host,opts);
    assert.equal(host.querySelector("img"),null);
    assert.match(host.textContent,/Unknown<img/);
    assert.doesNotMatch(api.brief(opts),/PRIVATE-/);
    assert.match(api.brief(opts),/conditional 1 \(melee attacks\)/);
    assert.ok(api.brief(opts).length<=2400);
    api.mount(host,{...opts,before:{match:{found:[]}}});
    assert.match(host.textContent,/Match your army/);
    w.benchmarkMode=()=>true;
    api.mount(host,opts);assert.equal(host.textContent,"");assert.equal(api.brief(opts),"");
  }finally{w.close();}
});
test("leader dependency and the opened rule survive a changed condition",()=>{
  const rules={game:"40k",faction:"Necrons",detachments:[{name:"Awakened Dynasty",dp:3,
    abilities:[{name:"Command",text:"While a Necrons Character model is leading this unit, add 1 to hit rolls."}]}]};
  const found=[{unit:{name:"Immortals",keywords:["Infantry"]},group:1,role:"bodyguard"},
    {unit:{name:"Guide",keywords:["Character"]},group:1,role:"leader"}];
  const {w,host,set}=mount({game:"40k",side:"A",before:{rules,faction:"Necrons",match:{found},names:"Awakened Dynasty"}});
  try{
    assert.match(host.querySelector("[data-da-led]").textContent,/hit 1 → off/);
    host.querySelector("[data-da-rule]").open=true;
    host.querySelector("[data-da-all]").open=true;
    set("mode","ranged");
    assert.equal(host.querySelector("[data-da-rule]").open,true);
    assert.equal(host.querySelector("[data-da-all]").open,true);
  }finally{w.close();}
});
test("target eligibility includes attached keywords and the movement state controls the new grant",()=>{
  const opts=fixture(),members=opts.enemy.match.found;
  members[0].unit.name="Escort";members[0].unit.keywords=["Character"];members[1].unit.name="Squad";
  Object.assign(members[0],{group:1,role:"leader"});
  Object.assign(members[1],{group:1,role:"bodyguard"});
  opts.before.rules.detachments[0].abilities.push({name:"Stay",text:"Friendly Boyz units ranged attacks have [Lethal Hits: Character] if they remained stationary this turn."});
  const {w,host,set,el,control}=mount(opts);
  try{
    assert.match(host.textContent,/rule checks have calculator support/);
    assert.equal(el("target").options.length,2);
    assert.match(el("target").options[1].textContent,/Escort \+ Squad/);
    set("mode","ranged");set("target","0");
    assert.equal(control.read().before.groups[1].mods.lethal,undefined);
    set("stationary","yes");
    assert.equal(control.read().before.groups[1].mods.lethal,true);
    assert.ok(host.querySelector("[data-da-gap]"));
    host.querySelector("[data-da-reset]").click();
    assert.equal(el("stationary").value,"");
    assert.equal(el("target").value,"");
  }finally{w.close();}
});
test("filter packaged timing windows independently of a loaded card and CP selection",()=>{
  const opts={...fixture(),timings:require("../../web/timings_40k.json")};
  const {w,host,el,set,control}=mount(opts);
  const timing=()=>host.querySelector("[data-da-timing]");
  try{
    assert.match(timing().textContent,/1 of 1 stratagems indexed/);
    assert.match(timing().textContent,/Fight · either turn/);
    assert.match(timing().textContent,/Shooting · your turn/);
    timing().open=true;
    set("phase","Shooting");set("turn","Opponent's turn");
    assert.match(timing().firstElementChild.textContent,/0 timing matches/);
    set("turn","Your turn");
    assert.match(timing().firstElementChild.textContent,/1 timing matches/);
    assert.ok(timing().open);
    set("step","start");
    assert.match(timing().textContent,/Other windows/);
    set("step","during");
    assert.match(timing().firstElementChild.textContent,/1 timing matches/);
    assert.equal(control.read().before.cpSpent,0);
    assert.equal(control.read().before.groups[0].mods.rerollHits,undefined);
    assert.equal(el("cp").value,"");
  }finally{w.close();}
});
