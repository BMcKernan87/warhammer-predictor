/* Free per-model tokens a 40K list hasn't declared, read from the datasheet's
 * own wargear options ("For every 3 models in this unit, this unit can have 1
 * Plasmacyte."). An option counts as free only when the unit's points lines have
 * no "per <item>" cost for it. Notes only: leaving a token out is legal. */
(function(root){
  "use strict";
  const norm=s=>String(s||"").toLowerCase().replace(/[’']/g,"'").replace(/\s+/g," ").trim();
  const words={one:1,a:1,an:1};
  const OPTION=/for every (\d+) models? in this unit,? (?:this unit|it) can have (\d+|one|an?) ([^.:]+?)\.?$/i;
  function tokens(unit){
    const out=[];
    for(const raw of Array.isArray(unit?.options)?unit.options:[]){
      const m=String(raw).replace(/<[^>]+>/g,"").trim().match(OPTION);
      if(!m)continue;
      const item=m[3].trim(),k=words[norm(m[2])]||parseInt(m[2],10);
      const cost=(Array.isArray(unit.points)?unit.points:[]).find(p=>norm(p?.models)===norm("per "+item));
      out.push({item,every:parseInt(m[1],10),per:k,cost:cost?parseInt(cost.cost,10)||0:0});
    }
    return out;
  }
  // entry: a parsed list entry {unit, models, wargear}. Returns plain-text notes.
  function undeclared(found){
    const notes=[];
    for(const e of Array.isArray(found)?found:[]){
      const models=Number.isInteger(e?.models)&&e.models>0?e.models:null;
      if(!models)continue;
      const gear=(Array.isArray(e.wargear)?e.wargear:[]).map(norm);
      for(const t of tokens(e.unit)){
        const allowed=Math.floor(models/t.every)*t.per;
        if(!allowed||t.cost)continue;
        const stem=norm(t.item).replace(/ tokens?$/,"");
        const declared=gear.filter(g=>g.includes(stem)).reduce((n,g)=>n+(parseInt(g,10)||1),0);
        if(declared>=allowed)continue;
        notes.push(`${e.unit.name}: ${allowed} ${t.item}${allowed>1?"s":""} allowed at no points cost (${t.per} per ${t.every} models), `+
          (declared?`${declared} declared`:"none declared"));
      }
    }
    return notes;
  }
  const api={tokens,undeclared};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHFreeGear=api;
})(typeof globalThis!=="undefined"?globalThis:this);
