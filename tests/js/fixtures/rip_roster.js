// Synthetic rosters for the rules-in-play tests (hand-built, no rules bundle).
const unit=(name,o={})=>({name,keywords:o.kw||["Infantry"],abilities:(o.ab||[]).map(a=>typeof a==="string"?{name:a,text:""}:a),
  models:[{name,M:String(o.M||6),T:String(o.T||4),Sv:String(o.Sv||3),inv_sv:o.inv||"",W:String(o.W||2),Ld:"6",OC:"2"}],
  composition:[(o.n||5)+" "+name],points:[{models:(o.n||5)+" models",cost:String(o.pts||100)}],weapons:o.weapons||[]});
const captain=unit("Captain",{kw:["Infantry","Character"],W:5,inv:"4",n:1,pts:80});
const squad=unit("Intercessor Squad",{n:5,pts:80});
const sniper=unit("Eliminator Squad",{n:3,pts:85,ab:["Infiltrators"],weapons:[{name:"Bolt sniper rifle",A:"1",skill:"2",S:"5",AP:"-2",D:"3",type:"Ranged",abilities:"Heavy, Precision"}]});
const tank=unit("Battle Tank",{kw:["Vehicle"],n:1,W:12,pts:900,M:10});
const dread=unit("Walker",{kw:["Vehicle","Walker"],n:1,W:9,pts:150});
const termies=unit("Terminators",{n:5,W:3,pts:180,ab:["Deep Strike",{name:"Teleport Assault",text:"You can add 1 to the Charge roll for this unit."}],M:5});
const boyz=unit("Boyz",{n:20,W:1,T:5,Sv:5,pts:170,M:6});
const A={found:[{unit:squad,models:5,group:1,role:"bodyguard"},{unit:captain,models:1,group:1,role:"leader"},{unit:tank,models:1},{unit:dread,models:1},{unit:termies,models:5}]};
const B={found:[{unit:sniper,models:3},{unit:boyz,models:20}]};
const loadout=(u,n)=>new Map((u.weapons||[]).map(w=>[w.name,n]));
module.exports={unit,captain,squad,sniper,tank,dread,termies,boyz,A,B,loadout};
