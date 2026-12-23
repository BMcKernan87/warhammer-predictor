// Shared unit review / attack calculator loadout, with synthetic names and rules.
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const AC=require('../../web/attack_calc'), X=require('./fixtures/ab_roster');
const page={GAME:'40k',norm:s=>s.toLowerCase().replace(/[^a-z0-9 ]+/g,' ').trim()};
vm.runInNewContext(fs.readFileSync(require.resolve('../../web/unitreview'),'utf8'),page);
const unit={...X.unit('Squad',{weapons:['Rifle','Cannon','Sidearm'].map(n=>X.wpn(n,{}))}),
  loadout:'Every model is equipped with: 1 Rifle; 1 Sidearm.',options:["1 model's rifle can be replaced with 1 cannon."]};
const loadout=page.urLoadout;
function check(u,models,wargear,expected){
  const entry={unit:u,models,wargear};
  assert.deepEqual(Object.fromEntries(loadout(u,models,entry)),expected);
  const attacker=AC.units({found:[entry]},{loadout})[0];
  assert.deepEqual(Object.fromEntries(AC.profiles(attacker).map(p=>[p.name,p.max])),expected);
}
check(unit,5,['4x Rifle','1x Cannon'],{Rifle:4,Cannon:1,Sidearm:5});
check(unit,5,['1x Cannon'],{Rifle:4,Cannon:1,Sidearm:5});
check(unit,5,['1x Cannon','5x Rifle'],{Rifle:4,Cannon:1,Sidearm:5});
check({...unit,options:['A model may be equipped with a cannon.']},1,['1x Cannon'],{Rifle:1,Cannon:1,Sidearm:1});
check({...unit,weapons:[unit.weapons[0],X.wpn('Cannon – normal',{}),X.wpn('Cannon – hot',{}),unit.weapons[2]]},
  5,['1x Cannon'],{Rifle:4,'Cannon – normal':1,'Cannon – hot':1,Sidearm:5});
// Two copies on one model cost one swap. The same slot can occur more than once.
check({...unit,options:['Each model may have its Rifle replaced with 2 Cannons.']},5,['4x Cannon'],{Rifle:3,Cannon:4,Sidearm:5});
check({...unit,options:['This model may also carry cannons.']},1,['3x Cannon'],{Rifle:1,Cannon:3,Sidearm:1});
check({...unit,options:[]},5,['4x Rifle','1x Cannon'],{Rifle:4,Cannon:1,Sidearm:5});
