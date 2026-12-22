// Rules in play: Precision, Heroic Intervention map, reserves, tempo, secondaries, facts block and claim checks.
// Run: node tests/js/rules_in_play.test.js  (no rules bundle or private data needed)
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const R=require("../../web/rules_in_play.js"),C=require("../../web/calc.js"),T=require("../../web/tactics.js"),M=require("../../web/mission_planner.js");
const web=p=>fs.readFileSync(path.join(__dirname,"../../web",p),"utf8");
const board=new Function("GAME",web("board.js")+";return {DEPLOY40K,BOARD};")("40k");
const deck=JSON.parse(web("missions_40k.json"));
const deps={calc:C,tactics:T,mission:M,deployments:board.DEPLOY40K,deck};
const close=(a,b,msg,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps,`${msg}: got ${a}, expected ${b}`);
const frac=([n,d])=>n/d;

// ---------------------------------------------------------------- Precision (shared fixture with Python)
const cases=JSON.parse(fs.readFileSync(path.join(__dirname,"../fixtures/rules_in_play/precision_cases.json"),"utf8")).cases;
const tgt=(p,models=1)=>({name:"t",toughness:p.toughness,save:p.save,invuln:p.invuln,wounds:p.wounds,models,modelWounds:Array(models).fill(p.wounds),fnp:null,dr:0,halve:false,keywords:[],def:{hitRanged:0,hitMelee:0,wound:0,woundIfStronger:0,stealth:false,notes:[]}});
const wpn=(w,precision=true)=>C.parseWeapon({name:"w",A:String(w.attacks),skill:String(w.skill),S:String(w.strength),AP:"-"+w.ap,D:String(w.damage),type:"Ranged",abilities:precision?"Precision":""},"40k");
for(const c of cases){
  const args={weapon:wpn(c.weapon),firers:c.weapon.firers,character:tgt(c.character),bodyguard:tgt(c.bodyguard,c.bodyguard.models)};
  const r=R.precisionExposure(args,deps);
  assert.equal(r.status,c.expected.status,c.id);
  close(r.pCharacterDies,frac(c.expected.p_character_dies),c.id+" P(character dies)");
  c.expected.character_wounds_lost.forEach((f,i)=>close(r.characterWoundsLost[i]||0,frac(f),`${c.id} character loses ${i}`));
  if(c.expected.after_character==="flagged")assert.match(r.afterCharacter,/^flagged/,c.id);
  if(c.expected.bodyguard_models_lost_after){
    // normal allocation resumes once the character is dead
    c.expected.bodyguard_models_lost_after.forEach((f,i)=>close(r.bodyguardModelsLostAfter[i]||0,frac(f),`${c.id} bodyguard loses ${i}`));
    assert.equal(r.afterCharacter,"exact");
  }
  if(c.expected.without_precision_p_character_dies){
    const n=R.precisionExposure({...args,weapon:wpn(c.weapon,false),precision:false},deps);
    close(n.pCharacterDies,frac(c.expected.without_precision_p_character_dies),c.id+" without Precision");
    assert.ok(n.characterWoundsLost.slice(1).every(p=>p===0),"without Precision the leader takes no damage while the bodyguard lives");
  }
}
{ // a heavier non-Precision volley damages the leader only once every bodyguard model is dead
  const c=cases[1],big={...c.weapon,attacks:12,ap:3,damage:2};
  const n=R.precisionExposure({weapon:wpn(big,false),firers:1,character:tgt(c.character),bodyguard:tgt(c.bodyguard,c.bodyguard.models),precision:false},deps);
  const all=C.resolve([{weapon:wpn(big,false),firers:1}],{...tgt(c.bodyguard,6),modelWounds:[2,2,2,2,2,4]},"40k");
  close(n.pCharacterDies,all.pDestroy,"leader dies only when the whole unit does");
  const bgTotal=10;close(n.characterWoundsLost.slice(1).reduce((a,b)=>a+b,0),all.woundsLost.slice(bgTotal+1).reduce((a,b)=>a+b,0),"leader damage needs > 10 bodyguard wounds");
}
{ // mixed-profile bodyguard, Toughness mismatch and Devastating Wounds are flagged, not numbers
  const c=cases[0],base={weapon:wpn(c.weapon),firers:2,character:tgt(c.character),bodyguard:tgt(c.bodyguard,5)};
  const mixed=R.precisionExposure({...base,bodyguard:{...base.bodyguard,mixedDefense:true}},deps);
  assert.equal(mixed.status,"flagged");assert.equal(mixed.pCharacterDies,undefined);
  assert.equal(R.precisionExposure({...base,bodyguard:{...base.bodyguard,toughness:5}},deps).status,"flagged");
  assert.equal(R.precisionExposure({...base,weapon:{...base.weapon,mortal:true}},deps).status,"flagged");
  assert.equal(R.precisionExposure({...base,bodyguard:null},deps).status,"not-applicable");
}

// ---------------------------------------------------------------- roster fixture
const {captain,squad,sniper,tank,dread,termies,boyz,A,B,loadout}=require("./fixtures/rip_roster.js");

{ // Precision table from rosters: 3 snipers against the attached Captain
  const P=R.precisionTable(A,B,{...deps,loadout});
  assert.equal(P.rows.length,1);
  const r=P.rows[0];
  assert.equal(r.attacker,"B");assert.equal(r.character,"Captain");assert.equal(r.firers,3);assert.equal(r.status,"exact");
  close(r.pCharacterDies,Math.round((1-Math.pow(13/18,3)-3*(5/18)*Math.pow(13/18,2))*1e4)/1e4,"3 snipers vs Captain");
}

// ---------------------------------------------------------------- Heroic Intervention map (same cases as tactics.test.js)
{
  const rulesA={detachments:[{name:"Det",abilities:[{name:"Fast Reactions",text:"Heroic Intervention costs 0CP for this unit."}]}],stratagems:[{name:"Counter-offensive",text:"..."}]};
  const H=R.reactionMap(A,rulesA,deps);
  const names=H.map.map(x=>x.unit);
  assert.ok(names.includes("Intercessor Squad + Captain"));
  assert.ok(names.includes("Walker"),"WALKER vehicle may intervene");
  assert.ok(!names.includes("Battle Tank"),"ineligible vehicle never appears in the map");
  assert.deepEqual(H.excluded.map(x=>x.unit),["Battle Tank"]);
  // Move "-" cannot be moved at all (core rule 02.02); an AIRCRAFT with a Move is still only flagged
  const flyer=M=>({unit:{...dread,name:"Flyer",keywords:["Vehicle","Aircraft","Character"],models:[{...dread.models[0],M}]},models:1});
  const F1=R.reactionMap({found:[flyer("-")]},rulesA,deps),F2=R.reactionMap({found:[flyer('20"')]},rulesA,deps);
  assert.match(F1.excluded[0].reason,/cannot be moved/);assert.equal(F1.map.length,0);
  assert.equal(F2.map[0].status,"unverified");assert.match(F2.map[0].notes[0],/AIRCRAFT/);
  assert.equal(T.heroic({mode:"leap",vehicle:true,characterOrWalker:false}).status,"ineligible");
  assert.deepEqual(H.map[0].modes.map(m=>[m.mode,m.cost,m.cap]),[["leap",1,12],["fray",2,6]]);
  assert.ok(H.unverified.some(x=>/Fast Reactions/.test(x.source)&&x.status==="unverified"),"faction rule listed as unverified");
  assert.ok(H.unverified.some(x=>/Counter-offensive/.test(x.source)));
  // a faction file holds every detachment (SM has every chapter's); only the chosen ones count
  const many={detachments:[{name:"Ironstorm Spearhead",abilities:[]},{name:"Forgefather’s Seekers",abilities:[{name:"Anvil",text:"Heroic Intervention for 0CP."}]},{name:"Champions of Fenris",abilities:[{name:"Wolf Watches",text:"Heroic Intervention for 0CP."}]}],
    stratagems:[{name:"Cleansing Sweep",detachment:"Terminator Assault",text:"Heroic Intervention."},{name:"Fire Drill",detachment:"Forgefather’s Seekers",text:"Overwatch."},{name:"Core Counter",text:"Counter-offensive."}]};
  const src=d=>R.reactionMap(A,many,deps,d).unverified.map(x=>x.source);
  assert.deepEqual(src("Ironstorm Spearhead + Forgefather's Seekers").filter(x=>!/^Intercessor|^Captain|^Walker/.test(x)),["Detachment Forgefather’s Seekers: Anvil","Stratagem Fire Drill","Stratagem Core Counter"],"only the chosen detachments, typed with either apostrophe");
  assert.equal(src("").filter(x=>/Fenris|Cleansing/.test(x)).length,2,"no detachment chosen: every one listed");
  const C=R.compute({da:"Ironstorm Spearhead",db:"Champions of Fenris"},A,A,{...deps,rulesA:many,rulesB:many});
  assert.ok(!C.reactions.A.unverified.some(x=>/Fenris/.test(x.source))&&C.reactions.B.unverified.some(x=>/Fenris/.test(x.source)),"compute passes each side's detachments");
}

// ---------------------------------------------------------------- reserves and arrival areas
const cards=Object.keys(board.DEPLOY40K);
assert.equal(cards.length,6);
for(const d of cards){
  const enemies=[{x:22,y:30,r:0},{x:10,y:50,r:1.5}];
  for(const side of ["A","B"]){
    const ds=R.arrivalArea({deployment:d,side,round:2,method:"deep-strike",enemies},deps);
    assert.equal(ds.status,"computed");
    assert.ok(ds.points.length>0,d);
    for(const [x,y] of ds.points)for(const e of enemies)assert.ok(Math.hypot(x-e.x,y-e.y)-e.r>8,`${d}: Deep Strike point ${x},${y} within 8" of an enemy`);
    // default: enemy still in its zone; every point is more than 8" from that zone
    const def=R.arrivalArea({deployment:d,side,round:2,method:"deep-strike"},deps),ez=board.DEPLOY40K[d][side==="A"?"D":"A"];
    for(const [x,y] of def.points)assert.ok(R.zoneDist(ez,x,y)>8,`${d}: point within 8" of enemy zone`);
    assert.equal(R.arrivalArea({deployment:d,side,round:1,method:"strategic-reserves"},deps).status,"ineligible","no strategic reserves in round 1");
    assert.equal(R.arrivalArea({deployment:d,side,round:1,method:"deep-strike"},deps).status,"ineligible");
    const sr2=R.arrivalArea({deployment:d,side,round:2,method:"strategic-reserves",enemies:[{x:-100,y:-100}]},deps);
    for(const [x,y] of sr2.points){
      assert.ok(Math.min(x,y,44-x,60-y)<=6,"strategic reserves within 6\" of an edge");
      assert.ok(R.zoneDist(ez,x,y)>0,`${d}: strategic reserves in enemy zone before round 3`);
    }
    const sr3=R.arrivalArea({deployment:d,side,round:3,method:"strategic-reserves",enemies:[{x:-100,y:-100}]},deps);
    assert.ok(sr3.points.some(([x,y])=>R.zoneDist(ez,x,y)===0),`${d}: round 3 may enter the enemy zone`);
  }
}
// exact zone distance, including the Search and Destroy centre cut-out
close(R.zoneDist(board.DEPLOY40K["Dawn of War"].A,22,30),10,"Dawn of War centre to zone");
close(R.zoneDist(board.DEPLOY40K["Search and Destroy"].A,22,30),9,"centre to cut zone");
close(R.zoneDist(board.DEPLOY40K["Search and Destroy"].A,10,14),0,"inside zone");
assert.equal(R.chargeOdds(8.01,0,deps),10/36,"base Deep Strike charge is exactly 10/36");
{
  const big={found:[{unit:tank,models:1},{unit:squad,models:5}]};
  const t=R.reserveTable(big,"A",{lay:"Hammer and Anvil"},deps);
  assert.deepEqual(t.overLimit,["Battle Tank"],"unit over 50% of the points flagged");
  assert.ok(t.rows.find(r=>r.unit==="Battle Tank").notes.some(n=>/over half/.test(n)));
  const ta=R.reserveTable(A,"A",{lay:"Hammer and Anvil"},deps);
  const tr=ta.rows.find(r=>r.unit==="Terminators");
  assert.equal(tr.earliest,"round 2");assert.equal(tr.charge.base,10/36);assert.equal(tr.charge.modified,15/36);
  assert.ok(tr.notes.some(n=>/\+1 to charge/.test(n)));
  assert.equal(ta.strategic.earliest,"round 2");
}

// ---------------------------------------------------------------- opening tempo (hand-worked)
{
  const objectives=[{id:"hA",kind:"homeA",territory:"A"},{id:"hB",kind:"homeB",territory:"B"},{id:"c",kind:"central",territory:"neutral"},{id:"x1",kind:"expansion",territory:"A"},{id:"x2",kind:"expansion",territory:"B"}];
  // A reaches centre in 1 move, x1 in 1; B reaches centre in 2, x2 in 1.
  const reach={A:{hA:0,c:1,x1:1,hB:null,x2:null},B:{hB:0,c:2,x2:1,hA:null,x1:null}};
  const t=R.tempo({deck,ma:"Take and Hold",mb:"Take and Hold",objectives,reach},deps);
  assert.equal(t.primary.A,"Battlefield Dominance");
  // A first. R1 A end: A holds hA,c,x1 (3) vs B 1 (home): BD1 2 VP. R2 command (B moved once: c unreachable for B): 3 objectives x3 + 2 non-home x2 = 13; R2 end: B moved once still, BD1 2 => 15 (cap 15).
  assert.deepEqual([t.branches.A.A.R1.lo,t.branches.A.A.R1.hi],[2,2]);
  assert.deepEqual([t.branches.A.A.R2.lo,t.branches.A.A.R2.hi],[15,15]);
  // B second, A first: B R1 end (A moved once): B holds hB,x2 = 2, A holds 3 => 0. R2 command (A moved twice, B once): B holds hB,x2: 2x3+1x2=8; centre contested at R2 end (B 2 moves, A 2): lo: A holds it -> B 2 vs A 3 -> BD1 0; hi: B holds it -> 3 vs 2 -> 2.
  assert.deepEqual([t.branches.A.B.R1.lo,t.branches.A.B.R1.hi],[0,0]);
  assert.deepEqual([t.branches.A.B.R2.lo,t.branches.A.B.R2.hi],[8,10]);
  assert.equal(t.branches.A.B.R2.status,"range","contested control stays a range");
  // B first: A second. A R1 end (B moved once): A holds hA,c,x1 vs B hB,x2: 2 VP. A R2 command (B moved twice: centre contested): lo 2 objectives 2x3+1x2=8; hi 13. R2 end: lo A 2 vs B 3 -> 0; hi 3 vs 2 -> 2.
  assert.deepEqual([t.branches.B.A.R1.lo,t.branches.B.A.R1.hi],[2,2]);
  assert.deepEqual([t.branches.B.A.R2.lo,t.branches.B.A.R2.hi],[8,15]);
  // Unknown territory stays unknown: Determined Acquisition needs enemy-territory counts
  const u=R.tempo({deck,ma:"Take and Hold",mb:"Disruption",objectives:objectives.map(o=>o.kind==="expansion"?{...o,territory:null}:o),reach},deps);
  assert.equal(u.primary.A,"Determined Acquisition");
  assert.ok(u.branches.A.A.R2.unknown.length>0,"enemy-territory clause stays unknown");
  // events listed, not scored
  const k=R.tempo({deck,ma:"Purge the Foe",mb:"Purge the Foe",objectives,reach},deps);
  assert.ok(k.branches.A.A.R1.events.some(e=>/destroyed/.test(e)));
  assert.equal(R.tempo({deck,ma:"",mb:"Take and Hold",objectives,reach},deps).status,"unknown");
}
{ // reach from the board card
  const rb=R.reachFromBoard({lay:"Dawn of War"},A,B,deps);
  assert.equal(rb.reach.A.O2,0,"own home in range at deployment");
  assert.equal(rb.reach.A.O1,1,"centre: 10\" from the zone, 7\" to control range, fastest Move 10\"");
}

// ---------------------------------------------------------------- secondaries
assert.deepEqual(Object.keys(deck.secondaries).filter(c=>!R.SECONDARIES[c]),[],"every one of the 18 cards has a clause or is reported unsupported");
assert.equal(Object.keys(deck.secondaries).length,18);
const S=(card,facts,o={})=>R.scoreSecondary({card,mode:o.mode||"tactical",window:o.window||"own-end",round:o.round||2,facts});
const hand=[
  ["No Prisoners",{kills:2},4],["No Prisoners",{kills:3},5],["Overwhelming Force",{objectiveKills:1},3],["Overwhelming Force",{objectiveKills:2},5],
  ["Plunder",{plundered:1},5],["Display of Might",{ownNML:3,enemyNML:2},2],["Display of Might",{ownNML:3,enemyNML:2},5,{window:"opponent-end"}],["Display of Might",{ownNML:2,enemyNML:2},0],
  ["Outflank",{edgeUnits:1,oppositeEdges:0},3],["Outflank",{edgeUnits:2,oppositeEdges:1},5],["Beacon",{beaconOutsideZone:1,beaconOutsideTerritory:0},3,{window:"opponent-end"}],["Beacon",{beaconOutsideZone:1,beaconOutsideTerritory:1},5,{window:"opponent-end"}],
  ["Beacon",{beaconOutsideZone:1,beaconOutsideTerritory:1},0,{window:"own-end"}],["Beacon",{beaconOutsideZone:1,beaconOutsideTerritory:1},5,{window:"own-end",round:5}],
  ["Cleanse",{cleansed:1},2],["Cleanse",{cleansed:2},5],["A Grievous Blow",{bigUnitsDestroyed:1},4,{mode:"fixed"}],["A Grievous Blow",{bigUnitsDestroyed:1},5],
  ["Defend Stronghold",{home:1,noEnemyInZone:1},5,{window:"opponent-end"}],["Defend Stronghold",{home:1,noEnemyInZone:0},3,{window:"opponent-end"}],["Defend Stronghold",{home:1,noEnemyInZone:1},0,{window:"opponent-end",round:1}],
  ["Engage on All Fronts",{quarters:3},2,{mode:"fixed"}],["Engage on All Fronts",{quarters:3},3],["Engage on All Fronts",{quarters:4},4,{mode:"fixed"}],["Engage on All Fronts",{quarters:4},5],
  ["Secure No Man's Land",{nmlObjectives:2},5],["Secure No Man's Land",{nmlObjectives:1},0],["Forward Position",{forward:1},5],
  ["Centre Ground",{centreUnit:1,enemyWithin3:0,enemyWithin6:1},3],["Centre Ground",{centreUnit:1,enemyWithin3:0,enemyWithin6:0},5],["Centre Ground",{centreUnit:1,enemyWithin3:1,enemyWithin6:1},0],
  ["Assassination",{charactersDestroyed:2,bigCharactersDestroyed:1,allCharactersDead:0},7,{mode:"fixed"}],["Assassination",{charactersDestroyed:1,bigCharactersDestroyed:0,allCharactersDead:0},5],
  ["A Tempting Target",{temptingHeld:1},5],["Behind Enemy Lines",{unitsInEnemyZone:1},3],["Behind Enemy Lines",{unitsInEnemyZone:2},5],
  ["Bring It Down",{bigModelsDestroyed:1},4,{mode:"fixed"}],["Bring It Down",{bigModelsDestroyed:1},5],["Burden of Trust",{guarded:2},4,{window:"opponent-end"}],["Burden of Trust",{guarded:3},5,{window:"opponent-end"}]
];
for(const [card,facts,vp,o] of hand){const r=S(card,facts,o);assert.ok(["calculated","conditional"].includes(r.status),card+" "+JSON.stringify(r));assert.equal(r.vp,vp,`${card} ${JSON.stringify(facts)} ${JSON.stringify(o||{})}`);}
for(const card of Object.keys(deck.secondaries))assert.ok(hand.some(h=>h[0]===card),card+" has a hand-worked example");
assert.equal(S("No Prisoners",{}).status,"unknown");
assert.equal(S("Not A Card",{}).status,"unsupported");
assert.equal(S("Bring It Down",{bigModelsDestroyed:1}).status,"conditional","timing not stated in our summary");
{
  const st=R.secondaryTable(A,B,deck,deps);
  assert.equal(st.rows.length,18);
  const ass=st.rows.find(r=>r.card==="Assassination");
  assert.match(ass.A.score,/^cannot score/,"B has no CHARACTERS");
  assert.match(ass.B.score,/1 enemy CHARACTER/);
  const bid=st.rows.find(r=>r.card==="Bring It Down");
  assert.match(bid.B.score,/Battle Tank/);assert.match(bid.A.score,/^cannot score/);
  assert.match(st.rows.find(r=>r.card==="A Grievous Blow").A.score,/Boyz/);
  assert.equal(st.defaultMode,"tactical");
}

// ---------------------------------------------------------------- facts block and claim checks
const F=R.compute({lay:"Hammer and Anvil",ma:"Purge the Foe",mb:"Take and Hold",ft:""},A,B,{...deps,loadout});
const block=R.factsBlock(F,{A:"Space Marines",B:"Orks"});
for(const h of ["RULES IN PLAY","PRECISION EXPOSURE","HEROIC INTERVENTION","RESERVES AND TURN-1 ARRIVALS","OPENING TEMPO","SECONDARIES"])assert.ok(block.includes(h),h);
assert.match(block,/Eliminator Squad Bolt sniper rifle \(3 models\) kills A:U2 Captain/);
assert.match(block,/Mode assumed: tactical/);
assert.match(block,/Unstoppable Force/);
const plan={moves:[{round:1,side:"A",unit:"Captain",action:"Hold back",reasoning:"The Captain is safe behind the Intercessors all game.",risk:"none"},
  {round:1,side:"A",unit:"Terminators",action:"Deep Strike",reasoning:"Terminators deep strike in turn 1 and charge.",risk:"Deep strike 6\" away from the Boyz for an easy charge."},
  {round:2,side:"A",unit:"Battle Tank",action:"Heroic Intervention",reasoning:"Battle Tank heroically intervenes to protect the line."},
  {round:2,side:"B",unit:"Boyz",action:"score",reasoning:"Orks score Assassination by killing characters.",purpose:"Space Marines score Assassination on the Captain? no."}],
  game_plans:{A:{summary:"Keep the Captain safe from Precision fire by screening."}}};
const flags=R.checkClaims(plan,F);
const kinds=flags.map(f=>f.kind);
assert.ok(kinds.includes("precision"),"safe Captain contradicts a Precision row");
assert.equal(flags.filter(f=>f.kind==="reserves").length,2,"turn-1 Deep Strike and 6\" arrival flagged");
assert.ok(kinds.includes("reaction"),"ineligible Heroic Intervention flagged");
assert.ok(!flags.some(f=>/Precision fire/.test(f.text)),"a sentence that acknowledges Precision is not flagged");
const ok={moves:[{reasoning:"The Captain is exposed to the Eliminators' Precision shots, so hide it out of sight."},{reasoning:"Terminators Deep Strike from round 2 more than 8\" away and need a 9+ charge."},{reasoning:"The Walker can Heroically Intervene."}]};
assert.deepEqual(R.checkClaims(ok,F),[],"a consistent plan is not flagged");
// secondaries with no targets
const sec=R.checkClaims({moves:[{reasoning:"Space Marines score Bring It Down on the Boyz."}]},F);
assert.ok(sec.some(f=>f.kind==="secondary"));
// html renders every table inside a horizontal scroller
const h=R.html(F,{A:"Space Marines",B:"Orks"});
assert.equal((h.match(/<table>/g)||[]).length,5);
assert.equal((h.match(/<div class="scroll"><table>/g)||[]).length,5);
assert.match(R.claimsHtml(flags),/contradict the computed facts/);
assert.match(R.claimsHtml([]),/no contradiction/);
console.log("Rules in play: Precision, reactions, reserves, tempo, secondaries, facts block and claim checks passed");
