// Synthetic rosters for the army-breakdown tests (hand-built, no rules bundle). Every expected value in
// tests/js/army_breakdown.test.js is worked by hand from these profiles.
const unit=(name,o={})=>({name,keywords:o.kw||["Infantry"],abilities:(o.ab||[]).map(a=>typeof a==="string"?{name:a,text:""}:a),
  models:[{name,M:String(o.M||6),T:String(o.T||4),Sv:String(o.Sv||3),inv_sv:o.inv||"",W:String(o.W||2),Ld:"6",OC:String(o.OC??2)}],
  composition:[(o.n||5)+" "+name],points:[{models:(o.n||5)+" models",cost:String(o.pts||100)}],weapons:o.weapons||[]});
const wpn=(name,o)=>({name,range:o.melee?"Melee":(o.range||24)+'"',A:String(o.A||1),skill:String(o.BS||3),S:String(o.S||4),AP:o.AP?"-"+o.AP:"0",D:String(o.D||1),type:o.melee?"Melee":"Ranged",abilities:o.ab||""});
const gunline=unit("Gunline",{n:5,pts:100,W:2,OC:2,weapons:[wpn("Bolter",{A:2,BS:3,S:4,range:24})]});
const leader=unit("Leader",{kw:["Infantry","Character"],n:1,pts:80,W:4,OC:1,
  ab:[{name:"Inspiring Command",text:"While this model is leading a unit, each time a model in that unit makes an attack, add 1 to the Hit roll."},
      {name:"Rites of Battle (Aura)",text:"While a friendly unit is within 6\" of this model, add 1 to its Leadership."},
      {name:"Tactical Precision",text:"While this model is leading a unit, each time a model in that unit makes a ranged attack that targets the closest eligible target, re-roll a Wound roll of 1."}],
  weapons:[wpn("Sword",{melee:true,A:3,BS:3,S:4,AP:1})]});
const tank=unit("Lascannon Tank",{kw:["Vehicle"],n:1,pts:200,M:10,T:10,Sv:3,W:12,OC:3,weapons:[wpn("Lascannon",{A:2,BS:3,S:12,AP:3,D:6,range:48})]});
const boyz=unit("Boyz",{n:20,pts:170,T:5,Sv:5,W:1,OC:2,weapons:[wpn("Choppa",{melee:true,A:3,BS:3,S:5,AP:1})]});
const wagon=unit("Battlewagon",{kw:["Vehicle"],n:1,pts:160,M:10,T:10,Sv:3,W:12,OC:3});
const sniper=unit("Sniper Team",{n:3,pts:60,W:1,Sv:4,weapons:[wpn("Sniper rifle",{A:1,BS:2,S:5,AP:2,D:3,range:36,ab:"Heavy, Precision"})]});
const termies=unit("Terminators",{n:5,pts:180,W:3,M:5,ab:["Deep Strike"],weapons:[wpn("Storm bolter",{A:2,BS:3,S:4,range:24})]});
const A={found:[{unit:gunline,models:5,group:1,role:"bodyguard"},{unit:leader,models:1,group:1,role:"leader"},{unit:tank,models:1}]};
const B={found:[{unit:boyz,models:20},{unit:wagon,models:1}]};
const loadout=(u,n)=>new Map((u.weapons||[]).map(w=>[w.name,n]));
module.exports={unit,wpn,gunline,leader,tank,boyz,wagon,sniper,termies,A,B,loadout};
