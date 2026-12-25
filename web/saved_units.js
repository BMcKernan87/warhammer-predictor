/* Saved units: your own attacks and your usual targets, kept in this browser so the numbers fill in with one tap.
 * Three kinds, each per game (40K or AoS):
 *   attacker  the attack half of the odds table's "Your numbers" (attacks, models, hit, S/AP or wound/Rend, Damage, abilities)
 *   target    the target half (Toughness, save, invulnerable save, Feel No Pain or ward, models, wounds)
 *   matchup   an Attack calculator pin: attacking unit, target unit, shooting or melee, and the weapon counts;
 *             it applies when both units are in the loaded lists
 * Stored in localStorage only (key wh-saved-v1), never sent anywhere. No AI, no data. Exposes WHSaved.
 */
(function(root){
  "use strict";
  const KEY="wh-saved-v1",KINDS=["attacker","target","matchup"],MAX=40;
  const FIELDS={
    "40k":{attacker:["attacks","firers","hit","S","ap","D","melee","hitMod","woundMod","rrh","rrw","lethal","sus","dev"],
      target:["T","save","invuln","fnp","models","W"]},
    aos:{attacker:["attacks","firers","hit","wound","rend","D","hitMod","woundMod","rrh","rrw","crit"],
      target:["save","fnp","models","W"]}};
  const g=game=>game==="aos"?"aos":"40k";
  const memStore=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
  function pickFields(game,kind,f){const out={};for(const k of FIELDS[g(game)][kind]||[])if(f&&f[k]!==undefined)out[k]=f[k];return out;}

  function create(storage){
    let S=storage;
    if(!S){try{S=root.localStorage;S.getItem(KEY);}catch(e){S=null;}}
    if(!S)S=memStore();
    const load=()=>{try{const x=JSON.parse(S.getItem(KEY)||"{}");return x&&typeof x==="object"&&Array.isArray(x.items)?x:{items:[]};}catch(e){return {items:[]};}};
    const save=x=>{try{S.setItem(KEY,JSON.stringify(x));return true;}catch(e){return false;}};
    let n=0;
    const id=()=>Date.now().toString(36)+"-"+(n++).toString(36)+"-"+Math.floor(Math.random()*1e6).toString(36);
    function list(game,kind){return load().items.filter(x=>x.game===g(game)&&(!kind||x.kind===kind));}
    // add one item; the same label and kind replaces the older one (so re-saving updates it)
    function add(game,kind,label,data){
      if(!KINDS.includes(kind))throw new Error("unknown kind "+kind);
      const name=String(label||"").trim().slice(0,60)||(kind==="target"?"Target":kind==="matchup"?"Matchup":"My unit");
      const x=load(),item={id:id(),game:g(game),kind,label:name,data:kind==="matchup"?{...data}:pickFields(game,kind,data)};
      x.items=x.items.filter(i=>!(i.game===item.game&&i.kind===kind&&i.label.toLowerCase()===name.toLowerCase()));
      x.items.push(item);
      // keep the newest MAX of each kind and game
      const mine=x.items.filter(i=>i.game===item.game&&i.kind===kind);
      if(mine.length>MAX){const drop=new Set(mine.slice(0,mine.length-MAX).map(i=>i.id));x.items=x.items.filter(i=>!drop.has(i.id));}
      return save(x)?item:null;
    }
    function remove(itemId){const x=load(),before=x.items.length;x.items=x.items.filter(i=>i.id!==itemId);save(x);return x.items.length<before;}
    const get=itemId=>load().items.find(i=>i.id===itemId)||null;
    return {list,add,remove,get};
  }

  // Include gear and upgrades, but avoid storing the entire rules bundle in a pin.
  function rosterKey(match) {
    return JSON.stringify(["A","B"].map(side=>(match[side]?.found||[]).map(({unit,...entry})=>[unit?.name,entry])));
  }
  function unitKey(U) {
    return JSON.stringify((U.members||[U.e]).map(e=>[e?.unit?.name,e?.models,e?.wargear,e?.enh,e?.role]));
  }
  function validSelection(sel,ps){
    const next=Object.fromEntries(ps.map(p=>[p.key,Math.min(p.max,Math.max(0,Math.floor(+sel?.[p.key]||0)))]));
    return Object.values(next).some(Boolean)?next:null;
  }

  /* An Attack calculator pin against the loaded units ({A:[{name}],B:[{name}]}): the side, attacker and target
   * indexes, trying the side it was saved on first. null when either unit isn't in the lists. */
  function findPin(pin,U){
    const d=pin&&pin.data||{},sides=d.side==="B"?["B","A"]:["A","B"];
    for(const side of sides){
      const own=U[side]||[],opp=U[side==="A"?"B":"A"]||[];
      const index=(list,name,key)=>{
        const exact=key?list.findIndex(u=>u.name===name&&unitKey(u)===key):-1;
        return exact>=0?exact:list.findIndex(u=>u.name===name);
      };
      const att=index(own,d.attacker,d.attackerKey),tgt=index(opp,d.target,d.targetKey);
      if(att>=0&&tgt>=0)return {side,att,tgt};
    }
    return null;
  }
  // chips for a list of saved items; data-pin-use / data-pin-del carry the id
  function chipsHtml(items,esc,opts={}){
    if(!items.length)return `<span class="src">${esc(opts.empty||"None saved yet.")}</span>`;
    return items.map(i=>`<span class="pin"><button type="button" class="pin-use" data-pin-use="${esc(i.id)}"${opts.missing&&opts.missing(i)?' aria-disabled="true" title="Not in the loaded lists"':""}>${esc(i.label)}</button><button type="button" class="pin-del" data-pin-del="${esc(i.id)}" aria-label="Remove ${esc(i.label)}">×</button></span>`).join("");
  }

  /* The Attack calculator's pin bar (40K and AoS share it). U: the loaded units {A:[{name}],B:[{name}]}. */
  function pinBar(store,game,U,esc,msg){
    const pins=store.list(game,"matchup");
    return `<div class="pins"><b class="pins-h">Pinned</b>${chipsHtml(pins,esc,{empty:"Nothing pinned yet: pin a unit and its usual target to bring them back with one tap.",missing:p=>!findPin(p,U)})}<button type="button" class="lnk" data-pin-add>Pin this matchup</button></div>${msg?`<p class="src pin-msg" aria-live="polite">${esc(msg)}</p>`:""}`;
  }
  // on: {use(id), del(id), add()}
  function wire(el,on){
    el.querySelectorAll("[data-pin-use]").forEach(b=>b.addEventListener("click",()=>on.use(b.dataset.pinUse)));
    el.querySelectorAll("[data-pin-del]").forEach(b=>b.addEventListener("click",()=>on.del(b.dataset.pinDel)));
    const a=el.querySelector("[data-pin-add]");if(a&&on.add)a.addEventListener("click",()=>on.add());
  }
  // a pin's data for the calculator's state {side, att, tgt, mode, sel}
  function pinData(st,A,T){return {side:st.side,attacker:A.name,attackerKey:unitKey(A),target:T.name,targetKey:unitKey(T),mode:st.mode,sel:{...(st.sel||{})}};}
  function pinLabel(d,melee){return d.attacker+" → "+d.target+" ("+(d.mode===melee?"melee":"shooting")+")";}
  /* Apply a pin to the calculator's state. Returns "" when applied, or why not. */
  function applyPin(store,id,U,st){
    const p=store.get(id);if(!p)return "";
    const f=findPin(p,U);if(!f)return p.data.attacker+" or "+p.data.target+" isn't in the loaded lists. Match lists with both in Lists and analysis.";
    Object.assign(st,{side:f.side,att:f.att,tgt:f.tgt,mode:p.data.mode,sel:{...(p.data.sel||{})},selKey:f.side+"|"+f.att+"|"+f.tgt+"|"+p.data.mode,pinSel:true});
    return "";
  }

  const api={KEY,FIELDS,create,pickFields,rosterKey,validSelection,findPin,chipsHtml,pinBar,wire,pinData,pinLabel,applyPin};
  Object.defineProperty(api,"shared",{get(){return api._s||(api._s=create());}});
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHSaved=api;
})(typeof globalThis!=="undefined"?globalThis:this);
