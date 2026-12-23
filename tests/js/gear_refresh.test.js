// A mounted calculator should agree with a fresh visit after equipment-only changes.
const assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const AC=require('../../web/attack_calc'), SV=require('../../web/saved_units'), X=require('./fixtures/ab_roster');
const dom=new JSDOM(), el=()=>dom.window.document.createElement('div');
const squad=X.unit('Squad',{weapons:[X.wpn('Rifle',{}), X.wpn('Cannon',{S:8,D:3})]});
const e={unit:squad,models:5,wargear:['Rifle']};
const ctx=()=>({names:{},match:{A:{found:[e]},B:X.B},saved,deps:{loadout:(u,n,a)=>a.wargear?new Map([[a.wargear[0],a.enh?2:n]]):X.loadout(u,n)}});
const saved=SV.create(), panel=el(), calc=AC.mount(panel,ctx,String);
calc.draw();
assert.equal(panel.querySelector('[data-w]').value,'5');
panel.querySelector('[data-pin-add]').click();
e.wargear[0]='Cannon';
calc.draw();
const fresh=el();AC.mount(fresh,ctx,String).draw();
assert.equal(panel.querySelector('.ac-out').innerHTML,fresh.querySelector('.ac-out').innerHTML);
assert.match(panel.querySelector('[data-w]').dataset.w,/Cannon/);
panel.querySelector('[data-pin-use]').click();
assert.equal(panel.querySelector('[data-w]').value,'5');
panel.querySelector('[data-pin-add]').click();
e.enh='Upgrade';
calc.draw();
panel.querySelector('[data-pin-use]').click();
assert.equal(panel.querySelector('[data-w]').max,'2');
assert.equal(panel.querySelector('[data-w]').value,'2');
const edited=panel.querySelector('[data-w]');
edited.value='1'; edited.dispatchEvent(new dom.window.Event('change'));
e.enh='Different upgrade';
calc.draw();
assert.equal(panel.querySelector('[data-w]').value,'1','a still-legal manual selection survives a roster edit');
assert.deepEqual(SV.validSelection({a:5,b:4},[{key:'a',max:2}]),{a:2});
dom.window.close();

{
  const page=new JSDOM(), panel=page.window.document.createElement('div');
  const weapons=['Plasma – standard','Plasma – supercharge'].map(n=>X.wpn(n,{}));
  const match={A:{found:[{unit:X.unit('Plasma',{weapons}),models:5}]},B:X.B};
  AC.mount(panel,()=>({names:{},match,saved,deps:{loadout:X.loadout}}),String).draw();
  function set(i,n){
    const input=panel.querySelectorAll('[data-w]')[i];input.value=n;
    input.dispatchEvent(new page.window.Event('change'));
  }
  assert.match(panel.textContent,/shares 5 uses with Plasma/);
  set(1,5);
  assert.match(panel.querySelector('[role=alert]').textContent,/5 shared uses/);
  assert.equal(panel.querySelector('.ac-out').textContent,'');
  set(1,3);set(0,2);
  assert.match(panel.textContent,/0 of 5 uses remaining/);
  assert.ok(panel.querySelector('.ac-out table'));
  page.window.close();
}
