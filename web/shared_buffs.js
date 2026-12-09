/* Buffs and debuffs shared by the Damage odds table and the Attack calculator, so a change is set once.
 * The store keeps, per game, the odds table's stack of step keys ("hit+", "rrh1", "fnp5" ...) and the
 * calculator's own fields that the table has no step for (+1 Strength, Lance, cover ...). The calculator's
 * buff and debuff fields that match a table step are read from, and written to, the stack, so ticking
 * "+1 to hit" in either place ticks it in the other. A calculator value with no table step (Sustained Hits 2,
 * Feel No Pain 4+, a 4+ ward) is kept as the calculator's own and listed under the table, never shown as a
 * different step. Kept for this visit only (not saved). No AI, no data. Exposes WHSharedBuffs.
 */
(function(root){
  "use strict";
  /* side "b" = the attacker's buffs, "d" = the defender's debuffs; values are the calculator's field values
   * (true for a tick box, the option value for a pick), best first, each with the table step it equals. */
  const MAP={
    "40k":[
      {side:"b",field:"hit",values:[[true,"hit+"]]},{side:"d",field:"hit",values:[[true,"hit-"]]},
      {side:"b",field:"wound",values:[[true,"wound+"]]},{side:"d",field:"wound",values:[[true,"wound-"]]},
      {side:"b",field:"ap",values:[[true,"ap"]]},{side:"d",field:"apWorse",values:[[true,"sv"]]},
      {side:"b",field:"rerollHits",values:[["all","rrh"],["ones","rrh1"]]},
      {side:"b",field:"rerollWounds",values:[["all","rrw"],["ones","rrw1"]]},
      {side:"b",field:"lethal",values:[[true,"lethal"]]},{side:"b",field:"sustained",values:[["1","sus1"]]},
      {side:"b",field:"dev",values:[[true,"dev"]]},
      {side:"d",field:"fnp",values:[["5","fnp5"],["6","fnp6"]]}],
    aos:[
      {side:"b",field:"hit",values:[[true,"hit+"]]},{side:"d",field:"hit",values:[[true,"hit-"]]},
      {side:"b",field:"wound",values:[[true,"wound+"]]},{side:"d",field:"wound",values:[[true,"wound-"]]},
      {side:"b",field:"ap",values:[[true,"ap"]]},{side:"d",field:"save",values:[[true,"sv"]]},
      {side:"b",field:"rerollHits",values:[["all","rrh"],["ones","rrh1"]]},
      {side:"b",field:"rerollWounds",values:[["all","rrw"],["ones","rrw1"]]},
      {side:"b",field:"critEffect",values:[["2hits","crit2"],["auto","critA"],["mortal","critM"]]},
      {side:"d",field:"ward",values:[["5","ward5"],["6","ward6"]]}]};
  const g=game=>game==="aos"?"aos":"40k";
  const empty=v=>v==null||v===""||v===false;
  const same=(a,b)=>a===true||b===true?a===b:String(a)===String(b);
  const entry=(game,side,field)=>MAP[g(game)].find(m=>m.side===side&&m.field===field)||null;

  function create(){
    const S={"40k":{keys:[],extra:{b:{},d:{}}},aos:{keys:[],extra:{b:{},d:{}}}},subs=new Set();
    const tell=game=>subs.forEach(f=>{try{f(g(game));}catch(e){}});
    // the odds table's stack of steps
    const keys=game=>S[g(game)].keys.slice();
    function setKeys(game,list){
      const s=S[g(game)];s.keys=[...new Set(list||[])];
      // a table step replaces the calculator's own value for the same field
      for(const m of MAP[g(game)])if(m.values.some(([,k])=>s.keys.includes(k)))delete s.extra[m.side][m.field];
      tell(game);
    }
    // the calculator's view: its buffs and debuffs, with mapped fields read from the stack
    function view(game){
      const s=S[g(game)],buffs={...s.extra.b},debuffs={...s.extra.d};
      for(const m of MAP[g(game)]){
        const hit=m.values.find(([,k])=>s.keys.includes(k));
        if(hit)(m.side==="b"?buffs:debuffs)[m.field]=hit[0];
      }
      return {buffs,debuffs};
    }
    // one calculator field changed: a value with a table step goes into the stack, anything else stays the calculator's own
    function setCalc(game,side,field,value){
      const s=S[g(game)],m=entry(game,side,field);
      delete s.extra[side][field];
      if(m){
        const own=new Set(m.values.map(([,k])=>k));s.keys=s.keys.filter(k=>!own.has(k));
        const hit=empty(value)?null:m.values.find(([v])=>same(v,value));
        if(hit)s.keys.push(hit[1]);else if(!empty(value))s.extra[side][field]=value;
      }else if(!empty(value))s.extra[side][field]=value;
      tell(game);
    }
    // the calculator's own settings that the table can't show, for a note under the table
    const extras=game=>{const s=S[g(game)];return [...Object.entries(s.extra.b).map(([f,v])=>({side:"b",field:f,value:v})),...Object.entries(s.extra.d).map(([f,v])=>({side:"d",field:f,value:v}))];};
    function clear(game){const s=S[g(game)];s.keys=[];s.extra={b:{},d:{}};tell(game);}
    const subscribe=f=>{subs.add(f);return ()=>subs.delete(f);};
    return {keys,setKeys,view,setCalc,extras,clear,subscribe};
  }
  // the table step that a calculator field and value equal, or null
  function stepFor(game,side,field,value){const m=entry(game,side,field),hit=m&&!empty(value)&&m.values.find(([v])=>same(v,value));return hit?hit[1]:null;}

  const api={MAP,create,stepFor,shared:create()};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHSharedBuffs=api;
})(typeof globalThis!=="undefined"?globalThis:this);
