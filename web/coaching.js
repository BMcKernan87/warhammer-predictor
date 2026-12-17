/* How Pip coaches: five general principles (list intent, macro plan and archetype, tempo, micro play,
 * preparation and composure), the prompt text that asks Pip to apply them, and checks on Pip's game plans.
 * The principles are paraphrased from a top competitive player's coaching video (December 2026) as general
 * advice. The page never names or quotes that person (standing privacy rule) and tags the advice [Judgement].
 * The checks only restate page facts: the list profile (army_profile.js) and our own mission summary
 * (missions_40k.json). The unit-count threshold for action-heavy dispositions is a stated heuristic.
 */
(function(root){
  "use strict";
  const VERSION="coaching.v1";
  const SOURCE="Coaching principles distilled from a top competitive player's coaching video (December 2026), paraphrased as general advice. Expert judgement, not tested on games.";
  const PRINCIPLES=[
    {area:"Intent",principle:"Every unit should have a job it does in most games (score, screen, kill a named kind of target, hold ground, support), and the ratios should serve one plan. Read a list as that plan: picture its turn 1 and turn 2, decide whether it is the aggressor or the reactor, and check its units deliver that. An action-heavy Force Disposition (Priority Assets, then Disruption and Reconnaissance) needs enough cheap units to do actions; a low unit count struggles there."},
    {area:"Macro",principle:"Separate macro, the whole-game plan of this army against that one (push, sit back, or half-push), from micro, the exact moves. Name each list's archetype (proactive board pressure, reactive gunline or castle, or mixed) and how the two archetypes meet: against a passive army the aggressor pushes; against a proactive one the reactive side makes the opponent come to it and punishes the overextension."},
    {area:"Tempo",principle:"Tempo is the macro plan executed at the right time. The side that goes first usually starts with it. A proactive army keeps its foot on the gas, because letting the opponent set the questions is how it loses; a reactive army picks the round it commits (often 3 or 4) and plays with more tempo once the game is stable. Name the signs that a side has lost the tempo, and when it is losing, recommend a drastic course correction (commit the reserves, take the big trade, change the scoring plan) instead of five turns of the same losing plan."},
    {area:"Micro",principle:"Small positional mistakes cascade: a gap in a screen, a charge that doesn't set up the pile-in, a pile-in or consolidation away from the objective or the next unit to tag. Strong players get more than a unit's average out of it because they move for the follow-up. Give exact sequencing: screens against deep strike and scouts, charge angles, pile-in and consolidate directions, pre-measured threat ranges before moving."},
    {area:"Preparation",principle:"The first game into an unfamiliar list or archetype is the most dangerous, and a player under pressure (heavy losses, must answer this turn) makes the most mistakes. Say what a first-time opponent most often gets wrong against each list, and for the side likely to be under pressure, give the calm line: what to accept losing, what to keep for scoring, and the one answer that matters this turn."}];
  const ARCHETYPES=["proactive","reactive","mixed"];

  // ---------------------------------------------------------------- prompt text
  function frameworkLines(){return PRINCIPLES.map(p=>"- ["+p.area+"] "+p.principle);}
  const PACE_SPEC="For each army: its archetype (proactive, reactive or mixed) and why, from its units and LIST PROFILE; the tempo it wants (alpha strike in rounds 1-2, a half-push, or hold until round 3-4 and then commit); who holds the tempo at the start and why (first turn, reach, reserves). Then for each army the observable signs by the end of round 2 that it has lost the tempo, and the drastic course correction to make if so (what to commit or change; never five turns of the same losing plan). Finish with the side likeliest to be under pressure after its opponent's first big turn and its calm line: what to accept losing, what to keep for scoring, the one answer that matters. Tag archetype and tempo calls [Judgement].";
  const PREP_SPEC="For each army, the 2-3 things a player facing it for the first time most often gets wrong (threat ranges, reserve and reactive-move timing, a key rule interaction), each with how to play around it, tagged.";
  const CHECKLIST_SPEC="5 short checks, at least two of them micro checks for this list (screen placement against deep strike or scouts, charge angle and pile-in or consolidate direction toward an objective or the next unit to tag, pre-measuring a named threat range)";
  const SCHEMA_IDENTITY='"archetype":"proactive|reactive|mixed","tempo":"<when this list wants to commit and why: e.g. alpha strike rounds 1-2, half-push, or hold until round 3 then commit>",';
  const SCHEMA_MATCHUP='"if_behind":"<the sign by the end of round 2 that this plan is losing here, and the drastic course correction to make then>",';

  // ---------------------------------------------------------------- checks on Pip's game plan
  const lc=s=>String(s||"").toLowerCase();
  const mentions=(s,name)=>{const n=lc(name).trim();if(!n)return false;const t=lc(s);if(t.includes(n))return true;
    const ws=n.split(/[\s+,()]+/).filter(w=>w.length>4);return ws.some(w=>new RegExp("\\b"+w.replace(/[^a-z0-9'-]/g,"")+"\\b").test(t));};
  const pct=v=>Math.round(v*100)+"%";
  /* g: Pip's plan for one side {identity:{archetype,tempo,engine}, if_behind}. P: that list's profile (army_profile.js)
   * or null. Returns [{kind, text, fact}]. */
  function checkPlan(g,P){
    const flags=[];if(!g)return flags;
    const id=g.identity||{},a=lc(id.archetype).trim();
    if(!a)flags.push({kind:"archetype",text:"No archetype given.",fact:"Pip should say whether this list is proactive, reactive or mixed."});
    else if(!ARCHETYPES.includes(a))flags.push({kind:"archetype",text:String(id.archetype),fact:"Archetype should be one of: proactive, reactive, mixed."});
    if(!String(g.if_behind||"").trim())flags.push({kind:"tempo",text:"No course correction given.",fact:"Pip should say how to spot that this plan is losing by round 2 and what to change then."});
    if(P){
      const engine=Array.isArray(id.engine)?id.engine:[];
      if(engine.length){
        const jobless=[...new Set(P.units.filter(u=>!engine.some(e=>e&&(mentions(e.unit,u.name)||u.name.split(/\s*\+\s*/).some(p=>mentions(e.unit,p))))).map(u=>u.name))];
        if(jobless.length)flags.push({kind:"intent",text:"Units with no standing job named: "+jobless.join(", ")+".",fact:"Every unit should have a job in most games; say what these do, or why they are in the list."});
      }
      const R=P.reach||{},reach=(R.fast||[]).length+(R.reserves||[]).length+(R.prePlaced||[]).length;
      if(a==="proactive"&&P.rangedShare!=null&&P.rangedShare>=0.6&&reach===0)flags.push({kind:"lean",text:"Archetype: proactive.",fact:`Shooting supplies ${pct(P.rangedShare)} of this list's damage potential and no unit has Move 10"+, Scouts, Infiltrators, Deep Strike or reserves: by the page's profile it looks reactive.`});
      if(a==="reactive"&&P.rangedShare!=null&&P.rangedShare<0.4)flags.push({kind:"lean",text:"Archetype: reactive.",fact:`Melee supplies ${pct(1-P.rangedShare)} of this list's damage potential: a reactive plan has to bring the fight to it, so say how.`});
    }
    return flags;
  }
  /* Intent check from page facts: how many of the primaries a Force Disposition can be paired into use actions
   * (our missions_40k.json summary), against the list's unit count and action-doers. */
  const SMALL_ARMY=10; // heuristic: 10 units or fewer is a small army for action-heavy missions
  function actionDemand(deck,disposition){
    if(!deck||!deck.matrix||!disposition||!deck.matrix[disposition])return null;
    const prim=Object.values(deck.matrix[disposition]);
    const act=prim.filter(p=>(deck.primaries[p]||[]).some(x=>/^action$/i.test(String(x.when||""))));
    return {disposition,primaries:prim.length,withActions:act};
  }
  function intentCheck(P,deck,disposition){
    const d=actionDemand(deck,disposition);if(!P||!d)return null;
    const units=P.totals.units,doers=(P.board&&P.board.actionDoers)||[];
    const heavy=d.withActions.length>=2;
    return {...d,units,actionDoers:doers.length,flag:heavy&&units<=SMALL_ARMY,
      text:`${d.disposition}: ${d.withActions.length} of its ${d.primaries} possible primaries use actions${d.withActions.length?" ("+d.withActions.join(", ")+")":""}. This list has ${units} units, ${doers.length} tagged as action-doers.`+
        (heavy&&units<=SMALL_ARMY?` With ${SMALL_ARMY} units or fewer, doing actions costs units the plan needs elsewhere; plan which units do them and when.`:"")};
  }

  /* AoS mission fit (page facts, stated heuristic): what the army's two battle tactic cards (our missions_aos.json
   * summary) ask for, against the list's unit count and its fast, flying and reserve units. A tactic that needs
   * "N or more friendly units" somewhere, or units that did or didn't move or charge, is a positioning demand;
   * one that needs units destroyed or damaged is a kill demand; one that needs control is a control demand. */
  const AOS_SMALL_ARMY=8; // heuristic: 8 units or fewer is a small AoS army for multi-unit battle tactics
  function aosTacticDemand(deck,cards){
    if(!deck||!deck.battle_tactics||!Array.isArray(cards)||!cards.length)return null;
    const rows=[];
    for(const c of cards){const C=deck.battle_tactics[c];if(!C)continue;
      for(const [tier,name,cond] of C.tactics||[]){
        const n=Math.max(0,...[...String(cond).matchAll(/(\d+) or more friendly units/gi)].map(m=>+m[1]));
        rows.push({card:c,tier,name,units:n||(/another|and a friendly unit|friendly units? .* and (?:a|another) friendly unit/i.test(cond)?2:/friendly unit/i.test(cond)?1:0),
          kill:/destroyed|damage allocated|slain/i.test(cond),control:/control|contest/i.test(cond),move:/charged|did not move|wholly outside|within \d+" of the centre|territory/i.test(cond)});
      }}
    return rows.length?{cards:cards.filter(c=>deck.battle_tactics[c]),tactics:rows}:null;
  }
  function aosIntentCheck(P,deck,cards){
    const d=aosTacticDemand(deck,cards);if(!P||!d)return null;
    const units=(P.units||[]).filter(u=>!u.static).length,fast=(P.reach&&P.reach.fast||[]).length,fly=(P.reach&&P.reach.fly||[]).length,res=(P.reach&&P.reach.reserves||[]).length;
    const multi=d.tactics.filter(t=>t.units>=2),maxN=Math.max(0,...d.tactics.map(t=>t.units)),kill=d.tactics.filter(t=>t.kill),pos=d.tactics.filter(t=>t.move);
    const flag=multi.length>=2&&units<=AOS_SMALL_ARMY;
    return {cards:d.cards,tactics:d.tactics.length,multi:multi.length,maxUnits:maxN,kill:kill.length,positioning:pos.length,units,fast,fly,reserves:res,flag,
      text:`Battle tactic cards ${d.cards.join(" + ")}: ${d.tactics.length} tactics; ${multi.length} need 2 or more friendly units in place (up to ${maxN}), ${pos.length} need units to move, charge or stand somewhere, ${kill.length} need enemy units damaged or destroyed. This list has ${units} units, ${fast} with Move 10"+, ${fly} with FLY and ${res} that can set up from reserve.`+
        (flag?` With ${AOS_SMALL_ARMY} units or fewer, the multi-unit tactics pull units away from the fight; pick which turns you aim for them and which units do them.`:"")};
  }

  // ---------------------------------------------------------------- page
  const ESC=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  function archetypeHtml(id,esc=ESC){
    if(!id||!(id.archetype||id.tempo))return "";
    const a=lc(id.archetype).trim();
    return `<p class="arch"><b>Archetype:</b> ${ARCHETYPES.includes(a)?esc(a[0].toUpperCase()+a.slice(1)):esc(id.archetype||"not given")}${id.tempo?` · <b>Tempo:</b> ${esc(id.tempo)}`:""} <span class="gtag t-judgement">Judgement</span></p>`;
  }
  function checksHtml(flags,intent,esc=ESC){
    const parts=[];
    if(intent)parts.push(`<p class="src"><b>Mission fit</b> <span class="gtag t-mission">Mission</span> ${esc(intent.text)}</p>`);
    if(!flags||!flags.length)parts.push(`<p class="src">Coaching check: archetype, course correction and unit jobs all given.</p>`);
    else parts.push(`<div class="warn"><b>Coaching check: ${flags.length} point${flags.length>1?"s":""} to look at</b><ul class="plan">${flags.map(f=>`<li>${esc(f.text)}<br>${esc(f.fact)}</li>`).join("")}</ul></div>`);
    return parts.join("");
  }

  const api={VERSION,SOURCE,PRINCIPLES,ARCHETYPES,SMALL_ARMY,frameworkLines,PACE_SPEC,PREP_SPEC,CHECKLIST_SPEC,SCHEMA_IDENTITY,SCHEMA_MATCHUP,checkPlan,actionDemand,intentCheck,AOS_SMALL_ARMY,aosTacticDemand,aosIntentCheck,archetypeHtml,checksHtml};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHCoaching=api;
})(typeof window!=="undefined"?window:globalThis);
