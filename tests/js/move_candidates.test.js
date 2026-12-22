// Ranked move candidates (web/move_candidates.js): page options per side and window, the checks on
// Pip's ranked moves, and top-k scoring against graded games. Synthetic fixtures only; no rules bundle.
// Run: node tests/js/move_candidates.test.js
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const web=p=>path.join(__dirname,"../../web",p);
const MC=require(web("move_candidates.js")),AB=require(web("army_breakdown.js")),C=require(web("calc.js")),T=require(web("tactics.js")),R=require(web("rules_in_play.js")),AOS=require(web("aos_play.js"));
const board=new Function("GAME",fs.readFileSync(web("board.js"),"utf8")+";return {DEPLOY40K,BOARD};")("40k");
const deck=JSON.parse(fs.readFileSync(web("missions_40k.json"),"utf8"));
const close=(a,b,msg,eps=0.051)=>assert.ok(Math.abs(a-b)<=eps,`${msg}: got ${a}, expected ${b}`);
const geo={deployments:board.DEPLOY40K,rip:R};
const all=F=>F.windows.flatMap(w=>[...w.A,...w.B]);
const find=(F,id)=>all(F).find(c=>c.id===id);
const byLabel=(F,win,side,re)=>F.windows.find(w=>w.key===win)[side].find(c=>re.test(c.label));

// ---------------------------------------------------------------- deployment-zone gap
// Hammer and Anvil: zones 0-18" and 42-60" along the long axis -> 24"; Search and Destroy (quarters) is closer.
assert.equal(MC.deployGap("Hammer and Anvil",geo),24);
assert.ok(MC.deployGap("Search and Destroy",geo)<24);
assert.equal(MC.deployGap("Not a card",geo),null);
assert.equal(MC.deployGap("Hammer and Anvil",{}),null,"no geometry, no gap");

// ---------------------------------------------------------------- 40K: ab_roster (Space Marines v Orks)
{
  const X=require("./fixtures/ab_roster.js");
  const deps={calc:C,tactics:T,rip:R,deployments:board.DEPLOY40K,deck,loadout:X.loadout};
  const setup={lay:"Hammer and Anvil",ma:deck.force_dispositions[0],mb:deck.force_dispositions[1],ft:"A"};
  const F=MC.compute(setup,{game:"40k",ab:AB.compute(setup,X.A,X.B,deps),rip:R.compute(setup,X.A,X.B,deps)},geo);
  assert.equal(F.version,"move-candidates.v1");assert.equal(F.gap,24);assert.equal(F.firstTurn,"A");
  assert.deepEqual(F.windows.map(w=>w.key),["deploy","reserves","r1","r2","r3","late"]);
  // every candidate: score = sum of its shown factors, unique id, ranked by score within its window
  const ids=new Set();
  for(const w of F.windows)for(const s of ["A","B"]){
    const L=w[s];assert.ok(L.length<=5);
    L.forEach((c,i)=>{assert.equal(c.rank,i+1);assert.equal(c.id,`${s}-${w.key}-${i+1}`);assert.ok(!ids.has(c.id));ids.add(c.id);
      close(c.score,c.factors.reduce((t,f)=>t+f.pts,0),c.id+" score is the sum of its factors");assert.ok(c.reason.length>10);
      if(i)assert.ok(L[i-1].score>=c.score,"descending page order");});
  }
  // Orks going second: both Marine units reach the Ork zone in round 1 (tank 10"+48", gunline 6"+24" >= 24"), but only the
  // tank takes 25%+ off an Ork unit (37% of the Battlewagon), so it alone counts: 1 x 1.5 + 2 (going second) + 1 = 4.5
  const hb=byLabel(F,"deploy","B",/Deploy back/);
  assert.equal(hb.score,4.5);assert.match(hb.reason,/Lascannon Tank/);assert.doesNotMatch(hb.reason,/Gunline/);assert.match(hb.reason,/24" gap/);
  // the Boyz (20 W1, 3 attacks...) remove 88% of the Gunline + Leader; that group carries 29% of the Marines' damage
  const tr=byLabel(F,"r2","B",/Boyz kills Gunline/);
  assert.ok(tr);assert.deepEqual(tr.refs,["B:U1"]);
  const share=tr.factors.find(f=>/of its wounds/.test(f.label));close(share.pts,0.88*5,"kill share x 5",0.11);
  // a target that deals no damage gets no key-piece factor and no claim about its damage share
  const tank=byLabel(F,"r2","A",/Lascannon Tank kills Battlewagon/);
  assert.ok(tank);assert.ok(!tank.factors.some(f=>/carries/.test(f.label)));assert.doesNotMatch(tank.reason,/0%/);
  // late game: protect the Marines' main damage piece (71% of output) from the Boyz
  const pv=byLabel(F,"late","A",/Keep Lascannon Tank alive/);assert.ok(pv);assert.equal(pv.refs[0],"A:U3");
  // reserves: neither list has Deep Strike
  assert.ok(F.windows[1].A.every(c=>c.kind!=="deep-strike"));
  // opening tempo is the known first-turn branch
  assert.match(byLabel(F,"r1","A",/Take the objectives/).reason,/going first/);
  // prompt block carries ids, scores and factors
  const block=MC.factsBlock(F,{A:"Space Marines",B:"Orks"});
  assert.match(block,/^MOVE CANDIDATES/);assert.match(block,/B-r2-\d Boyz kills Gunline \+ Leader \[B:U1\]/);assert.match(block,/not validated against real games/);
  assert.match(block,/Deployment, Orks \(Army B\):/);
}

// ---------------------------------------------------------------- 40K: rip_roster (Deep Strike, Scouts/Infiltrators)
{
  const Y=require("./fixtures/rip_roster.js");
  const deps={calc:C,tactics:T,rip:R,deployments:board.DEPLOY40K,deck,loadout:Y.loadout};
  const setup={lay:"Search and Destroy",ma:"Take and Hold",mb:"Purge the Foe"};
  const F=MC.compute(setup,{game:"40k",ab:AB.compute(setup,Y.A,Y.B,deps),rip:R.compute(setup,Y.A,Y.B,deps)},geo);
  // Terminators (Deep Strike, +1 charge text) are a reserve option and a round-2 arrival, never a round-1 one
  const ds=byLabel(F,"reserves","A",/Deep Strike Terminators/);
  assert.ok(ds);assert.equal(ds.kind,"deep-strike");assert.equal(ds.tag,"Rule");assert.ok(ds.objectives.length>0);
  close(ds.factors.find(f=>/objective/.test(f.label)).pts,ds.objectives.length*MC.WEIGHTS.objective,"2 points per objective in range on arrival");
  const ch=ds.factors.find(f=>/first charge/.test(f.label));close(ch.pts,MC.WEIGHTS.chargeP*T.chargeChance(8.01),"base 9+ charge on arrival");
  assert.ok(byLabel(F,"r2","A",/Bring in Terminators/));
  assert.ok(!F.windows.find(w=>w.key==="r1").A.some(c=>/Terminators/.test(c.label)&&c.kind!=="strike"));
  // Eliminators (Infiltrators) give B a forward-deployment option
  assert.ok(byLabel(F,"deploy","B",/Scouts and Infiltrators/).units.includes("Eliminator Squad"));
  // first turn not entered: tempo says which branch it used
  assert.match(byLabel(F,"r1","A",/Take the objectives/).reason,/first turn not entered/);
}

// ---------------------------------------------------------------- Age of Sigmar: aos_roster
{
  const Z=require("./fixtures/aos_roster.js");
  const ab=AOS.ab.compute({},Z.A,Z.B,{deployGap:14,battleplan:"Test Plan"}),rip=AOS.rip.compute({ft:"B"},Z.A,Z.B,{deployGap:14,battleplan:"Test Plan"});
  const F=MC.compute({ft:"B"},{game:"aos",ab,rip});
  assert.equal(F.game,"aos");assert.equal(F.gap,14);
  // turn-1 charge odds come from the AoS breakdown and are a factor of the strike
  const st=byLabel(F,"r1","A",/Night Knights into Bone Beast/);
  assert.ok(st);assert.deepEqual(st.refs,["A:U1"]);
  const knights=ab.A.units.find(u=>u.name==="Night Knights");
  close(st.factors.find(f=>/round-1 charge/.test(f.label)).pts,knights.turn1.charge*MC.WEIGHTS.chargeP,"charge chance x 4");
  // reserve rules (Lurk, Mist Form) give a hold-in-reserve option with no fixed timing claim
  const rv=byLabel(F,"reserves","B",/Bone Beast/);assert.ok(rv);assert.match(rv.reason,/read the warscroll/);
  // Control factors are capped
  for(const c of all(F))for(const f of c.factors)if(/Control/.test(f.label))assert.ok(f.pts<=MC.WEIGHTS.holderCap);
  assert.match(MC.factsBlock(F),/turn-1 charge odds/);
}

// ---------------------------------------------------------------- Pip's ranked moves: normalise and check
{
  const opt=(move,p,extra={})=>({move,units:[],p,why:"because [Judgement]",...extra});
  const full=[];
  for(const side of ["A","B"])for(let round=0;round<=5;round++)full.push({round,side,decision:round===0?"Deployment":"Round "+round,options:[opt("Hold the centre with A:U1",0.5,{recommended:true}),opt("Push the flank",0.3)]});
  const N=MC.normalise(full);
  assert.equal(N.length,12);
  // a clean ranking against A:U1 (Army A has it) passes, apart from B naming A:U1 without saying it is a target
  let flags=MC.check(N.filter(d=>d.side==="A").concat(N.filter(d=>d.side==="B").map(d=>({...d,options:d.options.map(o=>({...o,move:o.move.replace("A:U1","B:U1")}))}))),{sizes:{A:3,B:3}});
  assert.deepEqual(flags,[],"clean ranked moves give no flags");
  // probabilities over 100%, out of order, two picks, unknown unit, unknown candidate, round-1 Deep Strike, missing rounds
  const bad=MC.normalise([
    {round:1,side:"A",options:[opt("Deep Strike the Terminators onto the centre",0.3,{recommended:true}),opt("Shoot with A:U9",0.5,{recommended:true,candidate:"A-r1-9"}),opt("Hold",0.4)]},
    {round:1,side:"B",options:[opt("Infiltrate and arrive from reserves",0.4,{why:"Infiltrators set up pre-battle"})]},
    {round:"x",side:"C",options:[opt("nothing",0.5)]},{round:2,side:"A",options:[]}]);
  assert.equal(bad.length,2,"bad side and empty options dropped");
  const cands=MC.compute({ft:"B"},{game:"aos",ab:AOS.ab.compute({},require("./fixtures/aos_roster.js").A,require("./fixtures/aos_roster.js").B,{deployGap:14}),rip:null});
  flags=MC.check(bad,{sizes:{A:3,B:2},candidates:cands,game:"40k"});
  const kinds=k=>flags.filter(f=>f.kind===k);
  assert.match(kinds("probability")[0].text,/120%/);
  assert.equal(kinds("order").length,1);assert.equal(kinds("recommended").length,1);
  assert.match(kinds("unit")[0].text,/A:U9 is not a unit/);
  assert.match(kinds("candidate")[0].text,/A-r1-9/);
  assert.equal(kinds("reserves").length,1,"round-1 Deep Strike flagged; the Infiltrators exception is not");
  assert.equal(kinds("missing").length,10,"rounds 0 and 2-5 for both sides");
  // AoS has no fixed round-2 arrival rule here
  assert.equal(MC.check(bad,{sizes:{A:3,B:2},game:"aos"}).filter(f=>f.kind==="reserves").length,0);
}

// ---------------------------------------------------------------- top-k coverage on graded games
{
  const g=[{moves:[{match:"rank1",p:0.5,p1:0.5},{match:"rank2",p:0.3,p1:0.6},{match:"rank3",p:0.1,p1:0.4},{match:"no",p:0,p1:0.7}]},
           {moves:[{match:"first"},{match:"listed"},{match:"no"},{match:""}]}];
  const r=MC.coverage(g);
  assert.equal(r.n,7);close(r.top1,2/7,"top1",1e-12);close(r.top2,3/7,"top2",1e-12);close(r.top3,4/7,"top3",1e-12);
  assert.equal(r.listedRankUnknown,1);
  close(r.meanChanceOfRealChoice,0.9/4,"mean chance",1e-12);
  // Brier of the top pick: (0.5-1)^2 + 0.6^2 + 0.4^2 + 0.7^2 over 4
  close(r.brierTop1,(0.25+0.36+0.16+0.49)/4,"brier",1e-12);
  assert.equal(MC.coverage([]).top1,null);
}

// ---------------------------------------------------------------- page HTML
{
  const N=MC.normalise([{round:2,side:"A",decision:"Round 2",options:[{move:"Knights <b>charge</b>",p:0.55,why:"x",recommended:true,candidate:"A-r2-1"},{move:"Hold",p:0.3,why:"y"}]}]);
  const h=MC.rankedHtml(N,2,{A:"Soulblight",B:"Cities"});
  assert.match(h,/rk-pick/);assert.match(h,/55%/);assert.match(h,/page option A-r2-1/);assert.doesNotMatch(h,/<b>charge<\/b>/,"Pip's text is escaped");
  assert.match(MC.rankedHtml(N,3),/no ranked options for round 3/);
  assert.match(MC.flagsHtml([]),/consistent/);assert.match(MC.flagsHtml([{where:"Round 1, Army A",text:"t"}]),/1 thing/);
}

// AoS spells and prayers (Rules in play magic facts): chance to go off x what the page reads of the effect
{
  const Z=require("./fixtures/aos_roster.js");
  const ab=AOS.ab.compute({},Z.A,Z.B,{deployGap:14}),rip=AOS.rip.compute({ft:"B"},Z.A,Z.B,{deployGap:14});
  const bb=rip.units.B.find(u=>u.name==="Bone Beast");assert.ok(bb&&bb.health);
  const hp=(bb.models||1)*bb.health;
  rip.magic={A:{spells:[
    {name:"Bolt",kind:"spell",cv:7,casters:["Caster X"],odds:{cast:0.58,miscast:0.03},vsUnbind:0.4,mortal:{unit:"Bone Beast",v:8},inCalc:[]},
    {name:"Ward Song",kind:"prayer",cv:4,casters:["Priest Y"],odds:{thisTurn:0.5,within3:0.9},vsUnbind:null,mortal:null,inCalc:["+1 to save rolls"]},
    {name:"Unreadable",kind:"spell",cv:6,casters:["Caster X"],odds:{cast:0.72},vsUnbind:null,mortal:null,inCalc:[]},
    {name:"Bolt",kind:"spell",cv:7,casters:["Caster X"],odds:{cast:0.58},vsUnbind:0.4,mortal:{unit:"Bone Beast",v:8},inCalc:[]},
    {name:"No Caster",kind:"spell",cv:6,casters:[],odds:{cast:0.72},mortal:{unit:"Bone Beast",v:9},inCalc:[]}]},B:{spells:[]}};
  const F=MC.compute({ft:"B"},{game:"aos",ab,rip});
  const bolt=byLabel(F,"r1","A",/Cast Bolt at Bone Beast/);assert.ok(bolt,"mortal spell is a round-1 option");
  assert.equal(bolt.tag,"Rule");assert.match(bolt.factors[0].label,/goes off 40% against the enemy unbind \(casting value 7\)/);
  close(bolt.factors[0].pts,Math.round(0.4*Math.min(1,8/hp)*MC.WEIGHTS.spellShare*10)/10,"p x share x weight");
  const song=byLabel(F,"r2","A",/Chant Ward Song before the key fight/);assert.ok(song);
  close(song.score,Math.round(0.5*MC.WEIGHTS.spellRead*10)/10,"prayer: p x weight");assert.match(song.factors[0].label,/answered this turn 50%/);
  assert.ok(!all(F).some(c=>/Unreadable|No Caster/.test(c.label)),"unread effects and spells with no caster are left out");
  assert.ok(!F.windows.find(w=>w.key==="r1").B.some(c=>c.kind==="spell"),"no spells for a side without any");
  assert.ok(!F.windows.find(w=>w.key==="r3").A.some(c=>c.kind==="spell"),"spells are hero-phase options in rounds 1 and 2 only");
  assert.match(F.scope,/spells and prayers/);
  assert.equal(F.windows.find(w=>w.key==="r1").A.filter(c=>/Bolt/.test(c.label)).length,1,"a spell listed twice in the facts is one option");
  const F2=MC.compute({ft:"B"},{game:"aos",ab,rip:{...rip,magic:{A:{spells:[{name:"Summon Gnasher",kind:"spell",cv:6,casters:["Caster X"],odds:{cast:0.72},vsUnbind:null,mortal:null,inCalc:[],summon:true}]},B:{spells:[]}}}});
  assert.ok(byLabel(F2,"r1","A",/^Summon Gnasher$/),"no doubled verb");assert.ok(!byLabel(F2,"r2","A",/Gnasher/),"summoned once, in round 1");
}
// Reach (2026-12-22): 14" between the zones. Spells are cast before the move; attacks come after it.
{
  const Z=require("./fixtures/aos_roster.js");
  const ab=AOS.ab.compute({},Z.A,Z.B,{deployGap:14}),rip=AOS.rip.compute({ft:"B"},Z.A,Z.B,{deployGap:14});
  const bolt=(range,ft)=>MC.compute({ft},{game:"aos",ab,rip:{...rip,magic:{B:{spells:[]},A:{spells:[{name:"Bolt",kind:"spell",cv:7,casters:["Blood Lord"],odds:{cast:0.58},vsUnbind:null,
    target:{side:"enemy",range},mortal:{unit:"Shield Spearmen",v:4},inCalc:[]}]}}}});
  const at=(F,w)=>byLabel(F,w,"A",/Cast Bolt/);
  // 18" covers the gap at once
  assert.match(at(bolt(18,"A"),"r1").reason,/Range 18": in reach \(14" between the zones\)/);
  // 12" does not when you go first; if the enemy (Move 5) goes first it can come within 12"
  assert.equal(at(bolt(12,"A"),"r1"),undefined,"first turn, nobody has moved: out of range");
  const late=at(bolt(12,"B"),"r1");assert.match(late.reason,/works only if Shield Spearmen comes forward/);
  assert.ok(late.factors.some(f=>f.pts===-MC.WEIGHTS.needsEnemy&&/comes within 12"/.test(f.label)));
  // by round 2 the caster (Move 6) has closed to 8"
  assert.match(at(bolt(12,"A"),"r2").reason,/in reach \(14" between the zones, 6" of it covered/);
  // 1": 14 - 6 = 8", the Spearmen's two moves of 5 make 11
  assert.match(at(bolt(1,"A"),"r2").reason,/only if/);
  // attacks: 60" apart, the Night Knights (19.5" and one more move of 12") and any target (two moves of up to 8") never meet in round 2
  const far=AOS.ab.compute({},Z.A,Z.B,{deployGap:60}),near=AOS.ab.compute({},Z.A,Z.B,{deployGap:14});
  const trades=(ab,w)=>MC.compute({ft:"A"},{game:"aos",ab,rip:null}).windows.find(x=>x.key===w).A.filter(c=>c.kind==="trade").map(c=>c.label);
  assert.ok([...trades(near,"r2"),...trades(near,"r3")].some(l=>/^Night Knights/.test(l)));assert.ok(!trades(far,"r2").some(l=>/^Night Knights/.test(l)),"left out: "+trades(far,"r2"));
}
console.log("move candidates: page options, Pip ranking checks and top-k scoring pass");
