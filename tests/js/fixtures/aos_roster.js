// Synthetic Age of Sigmar warscrolls (made up for tests, not from any rules export) with values chosen so the
// expected damage can be worked by hand. Used by tests/js/aos_play.test.js and aos_ui.test.js.
const W=(name,type,A,hit,wound,rend,D,abilities="",range="")=>({name,type,range,A,hit,wound,rend,D,abilities});
const knights={name:"Night Knights",role:"Cavalry",keywords:["CAVALRY","VAMPIRE","WARD"],stats:{Move:'12"',Save:"3+",Control:"1",Health:"3",Ward:"6+",UnitSize:"5",Cost:"200"},
  weapons:[W("Lance","MELEE","3","3+","3+","1","1","Anti-INFANTRY (+1 Rend), Charge (+1 Damage)"),W("Steed Hooves","MELEE","2","5+","3+","-","1","")],
  abilities:[{name:"Ride Down",phase:"Charge Phase",type:"Offensive",text:"Declare: Pick an enemy unit this unit passed across. Effect: Roll a D3. On a 2+, inflict that much mortal damage on the target."}]};
const lord={name:"Blood Lord",role:"Infantry Hero",keywords:["HERO","INFANTRY","VAMPIRE","WIZARD"],stats:{Move:'6"',Save:"4+",Control:"2",Health:"6",Ward:"",UnitSize:"1",Cost:"150"},
  weapons:[W("Cursed Blade","MELEE","6","3+","3+","2","2","Crit (Mortal)")],
  abilities:[{name:"Quickblood",phase:"Hero Phase",type:"Offensive",text:"Declare: Make a casting roll of 2D6. Effect: This unit has STRIKE-FIRST until the start of your next turn."},
    {name:"Mist Form",phase:"Movement Phase",type:"Movement",text:"Effect: Remove this unit from the battlefield and set it up again more than 9\" from all enemy units."}]};
const archers={name:"Grave Archers",role:"Infantry",keywords:["INFANTRY","CHAMPION"],stats:{Move:'5"',Save:"5+",Control:"1",Health:"1",Ward:"",UnitSize:"10",Cost:"100"},
  weapons:[W("Bow: Volley","RANGED","2","5+","4+","-","1","",'18"'),W("Bow: Aimed","RANGED","1","4+","4+","1","1","",'24"'),W("Knife","MELEE","1","5+","5+","-","1","")],abilities:[]};
const spearmen={name:"Shield Spearmen",role:"Infantry",keywords:["INFANTRY","WARD"],stats:{Move:'5"',Save:"4+",Control:"1",Health:"1",Ward:"6+",UnitSize:"10",Cost:"100"},
  weapons:[W("Spear","MELEE","1","4+","4+","-","1","")],
  abilities:[{name:"Shield Wall",phase:"Defensive reaction",type:"Defensive",text:"Effect: Subtract 1 from hit rolls for shooting attacks that target this unit."}]};
const beast={name:"Bone Beast",role:"Monster",keywords:["MONSTER"],stats:{Move:'8"',Save:"4+",Control:"5",Health:"12",Ward:"",UnitSize:"1",Cost:"300"},
  weapons:[W("Jaws","MELEE","4","3+","2+","2","D3","Crit (2 Hits)")],
  abilities:[{name:"Lurk",phase:"Deployment",type:"Special",text:"Declare: Pick this unit. Effect: Set up this unit in reserve in the tunnels."},
    {name:"Regrow",phase:"End of Turn",type:"Special",text:"Effect: Heal (D3) this unit."}]};
const rulesA={game:"aos",faction:"Testers",units:[knights,lord,archers],faction_rules:[
  {name:"Thirst",kind:"Battle Formations",group:"Night Riders",text:"Effect: Add 1 to wound rolls for combat attacks made by friendly VAMPIRE units that charged in the same turn."},
  {name:"Fog",kind:"Battle Formations",group:"Ghost March",text:"Effect: Add 1 to hit rolls for combat attacks made by friendly VAMPIRE units while they are wholly within 12\" of a terrain feature."},
  {name:"Fangs",kind:"Battle Formations",group:"Bat Swarm",text:"Effect: Melee weapons used by friendly VAMPIRE units have Crit (Mortal)."}]};
const rulesB={game:"aos",faction:"Others",units:[spearmen,beast],faction_rules:[
  {name:"Rally Cry",kind:"Grand Host",group:"Battle Traits",text:"Declare: Pick a friendly unit. Effect: Add 1 to charge rolls for that unit."},
  {name:"Rally Cry",kind:"Grand Host",group:"Battle Traits",text:"Declare: Pick a friendly unit. Effect: Add 1 to charge rolls for that unit."}]};
const A={found:[{unit:knights,models:5},{unit:lord,models:1,warlord:true},{unit:archers,models:10}]};
const B={found:[{unit:spearmen,models:50},{unit:beast,models:1}]};
module.exports={knights,lord,archers,spearmen,beast,rulesA,rulesB,A,B};
