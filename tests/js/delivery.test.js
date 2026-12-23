// Conditional charge-and-fight decisions. No private rules files or model calls.
const assert=require("node:assert/strict"), {JSDOM}=require("jsdom"),fs=require("node:fs"),path=require("node:path");
const D=require("../../web/delivery.js"),X=require("./fixtures/ab_roster.js"),Y=require("./fixtures/aos_roster.js");
const close=(a,b,eps=1e-10)=>assert.ok(Math.abs(a-b)<eps,a+" vs "+b);

// Enumerate two and three dice independently of the kernel. Check all four
// ways to allocate one CP, including never doubling it across phases.
for(const n of [2,3]){
  const counts=Array(6*n+1).fill(0);
  for(let i=1;i<=6;i++)for(let j=1;j<=6;j++)for(let k=1;k<=(n===2?1:6);k++)counts[i+j+(n===2?0:k)]++;
  for(let need=2;need<=6*n;need++){
    const p=counts.slice(need).reduce((a,b)=>a+b)/6**n;
    close(D.roll(need,n),p);
    for(const policy of ["none","boost","retry","flex"]){
      const reroll=policy==="retry"||policy==="flex",boost=policy==="boost"||policy==="flex";
      const q=D.sequence(need,policy,{chance:.4,damage:3},{chance:.7,damage:5},n);
      close(q.contact,reroll?1-(1-p)**2:p);
      close(q.overall,p*(boost?.7:.4)+(reroll?(1-p)*p*.4:0));
      close(q.damage,p*(boost?5:3)+(reroll?(1-p)*p*3:0));
      close(q.conditional*q.contact,q.overall);
    }
  }
}
assert.throws(()=>D.roll(null),/required roll/);
assert.throws(()=>D.roll(9,4),/required roll/);
assert.throws(()=>D.nazFight({fighters:6,target:"term"}),/Meganobz/);
assert.throws(()=>D.nazFight({fighters:2,target:"wraith",goal:8}),/target threshold/);

// Rounded values from the independent Pip comparison for its fixed examples.
for(const [fighters,term,wraith,shard] of [[2,.6407,.3478,5.15],[3,.8071,.5405,6.07],[5,.9561,.8211,7.91]]){
  const a=D.nazFight({target:"term",fighters});
  close(a.chance,term,.00005);
  close(D.nazFight({target:"wraith",fighters,goal:3}).chance,wraith,.00005);
  close(D.nazFight({target:"shard",fighters}).damage,shard,.005);
}
const wraith=D.nazFight({fighters:3,target:"wraith"});
assert.ok(wraith.three>wraith.six && wraith.six>wraith.wipe);
close(wraith.wipe,.0022,.00005);
close(D.nazFight({fighters:3,target:"term",boost:true}).chance,.9470,.00005);
for(const inside of [false,true])for(const near of [false,true]){
  const awake=D.gauss({awake:true,inside,near});
  close(awake.damage,11.81,.005);
  const court=D.gauss({awake:false,inside,near});
  close(court.damage,inside?(near?19.41:12.96):(near?17.01:11.34),.005);
  assert.ok(D.gauss({awake:false,inside,near,riled:true}).damage<court.damage);
  assert.ok(D.gauss({awake:false,inside,near,firers:5}).damage<court.damage);
}

// Exercise the browser script against both systems, *without* Node globals.
const dom=new JSDOM("<div id='panel'></div>",{runScripts:"outside-only"});
const w=dom.window,el=w.document.getElementById("panel");
for(const name of ["calc","rules_in_play","army_breakdown","attack_calc","aos_play","delivery"])
  w.eval(fs.readFileSync(path.join(__dirname,"../../web",name+".js"),"utf8"));
function render(game,match,benchmark=false,side="A"){
  w.WHDelivery.render(el,{game,side,match,benchmark,deps:{loadout:X.loadout}});
  const panel=el.querySelector("details");
  panel.open=true;
  panel.dispatchEvent(new w.Event("toggle"));
}
const field=k=>el.querySelector('[data-del="'+k+'"]');
const out=()=>field("out").textContent;
function set(k,value){
  const f=field(k);
  if(f.type==="checkbox")f.checked=value;else f.value=String(value);
  f.dispatchEvent(new w.Event("change",{bubbles:true}));
}
render("40k",X);
assert.match(field("unit").textContent,/Gunline \+ Leader/);
assert.match(out(),/Choose the required roll/);
set("goal",1);set("roll",9);
assert.match(out(),/27\.8%/);assert.match(out(),/45\.9%/);
set("retry",true);assert.match(out(),/47\.8%/);
set("p0",0);assert.match(out(),/No melee/);
set("mode","ork");assert.match(out(),/22\.4% overall/);assert.match(out(),/26\.6% overall/);
set("need3",7);assert.match(out(),/47\.1% overall/);
set("fight5",3);assert.match(out(),/22\.4% overall/);
set("target","wraith");assert.match(out(),/54\.1%/);
set("goal",7);assert.match(out(),/0\.22%/);
set("target","shard");assert.match(out(),/6\.07 after contact/);
set("mode","necron");assert.match(out(),/11\.34 mean wounds/);
set("near",true);assert.match(out(),/17\.01 mean wounds/);
render("aos",Y);
assert.equal(field("mode"),null);
assert.match(field("unit").textContent,/Night Knights/);
set("roll",9);set("goal",3);assert.match(out(),/27\.8%/);
const before=out();set("p0",1);assert.notEqual(before,out());
set("dice",3);assert.match(out(),/74\.1%/);
render("40k",X,true,"B");
assert.equal(field("mode"),null);assert.match(field("unit").textContent,/Boyz/);
assert.doesNotMatch(el.textContent,/Nazdreg|Immortals/);
render("40k",{A:X.A,B:{found:[]}});
assert.match(el.textContent,/Match two lists/);
const night={unit:{...X.wagon,name:"Nightbringer"},models:1};
const ctx={game:"40k",side:"A",match:{A:X.A,B:{found:[night]}},deps:{loadout:X.loadout}};
w.WHDelivery.trade(el,ctx,{attacker:X.A.found[0],defender:night,mode:"ranged"});
assert.match(el.textContent,/Gunline.*Nightbringer.*Bolter.*24″/);
assert.match(out(),/Line of sight unverified.*Range unverified/);
set("gap",24);set("sight","clear");
const open=out();set("cover",true);assert.notEqual(out(),open);
set("gap",25);assert.match(out(),/No selected weapon in range/);
set("sight","blocked");assert.match(out(),/blocked/);
w.WHDelivery.trade(el,{game:"aos",side:"A",match:Y},{attacker:Y.A.found[0],defender:Y.B.found[0],mode:"melee"});
assert.match(out(),/Charge roll unknown/);
set("charge",9);assert.match(out(),/27.8%/);
dom.window.close();
console.log("Charge odds, CP branches, reference exercises and live 40K and AoS groups passed.");
