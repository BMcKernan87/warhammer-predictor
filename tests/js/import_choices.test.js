// Real selectors and inline application logic with synthetic rules, no network or boot.
const {test}=require('node:test'), assert=require('node:assert/strict');
const {JSDOM}=require('jsdom'),fs=require('node:fs');
const read=f=>fs.readFileSync(require.resolve('../../web/'+f),'utf8');
const html=read('index.html'),inline=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).find(s=>s.includes('function renderPlan'));
const X=require('./fixtures/ab_roster');
async function fixture(units=[X.gunline]){
  const {window:w}=new JSDOM(html,{runScripts:'outside-only'});
  w.eval(read('army_rules.js'));
  w.eval(read('listparse.js'));
  w.rules={faction:'Blue',units,detachments:[{name:'First',dp:1},{name:'Second',dp:2}]};
  w.eval(read('unitreview.js')+'\n'+inline.slice(0,inline.lastIndexOf('window.addEventListener("hashchange", route);'))+'\nwindow.run=code=>eval(code)');
  const run=w.run,q=id=>w.document.getElementById(id);
  run(`GAME="40k";IDX={"40k":{factions:[rules]}};
    rulesFor=async()=>rules;rulesExtra=async()=>null;alliesFor=async()=>[];ufwLoad=async()=>{};urFreqLoad=async()=>{};
    clearMatchAdvice=()=>{};render=()=>{};showMatches=()=>{};fillMissionSelects(GAME);`);
  for(const side of ['a','b']){
    q('f'+side).innerHTML='<option>Blue</option>';
    await run('fillDets($("#d'+side+'"),"Blue","First")');
    q('m'+side).value='Take and Hold';
  }
  await run('refreshMatches()');
  return {w,run,q};
}
for(const use of [true,false])test('Import conflict · '+(use?'pasted':'current'),async()=>{
  const {w,run,q}=await fixture();
  try{
    const text='Detachment: Second\nForce disposition: Reconnaissance\n5 Gunline';
    q('la').value=text;
    await run('refreshMatches()');
    assert.equal(run('pendingImport("a").mission.pasted'),'Reconnaissance');
    assert.equal(run('pendingImport("a").detachment.current'),'First');
    assert.equal(run('pendingImport("b")'),null);
    await q('import-a').querySelector(use?'[data-paste=use]':'[data-paste=keep]').onclick();
    const s=run('state()');
    assert.equal(s.ma,use?'Reconnaissance':'Take and Hold');
    assert.equal(s.da,use?'Second':'First');
    assert.equal(s.mb,'Take and Hold');
    assert.equal(s.db,'First');
    assert.equal(s.la,text,'original input is preserved');
    assert.equal(run('promptList(state(),"a")'),'5 Gunline');
    const check=run('listCheck(MATCH.a,"a")');
    assert.equal(check.dp,use?2:1);
    assert.ok(check.notes.includes('Mission · '+s.ma));
    assert.equal(run('pendingImport("a")'),null);
    assert.ok(q('import-a').hidden);
    q('la').value+='\n• Rifle';
    await run('refreshMatches()');
    assert.equal(run('pendingImport("a")'),null,'a gear edit should preserve the decision');
  }finally{w.close();}
});

const variants=['Solarite Power Gauntlets','Solarite Power Talons'].map(gear=>
  X.unit('Aquilon Terminators with '+gear,{weapons:[X.wpn(gear,{}),X.wpn('Shared gun',{})]}));
test('Choosing the second identical short name edits only its line and preserves costs and extra gear',async()=>{
  const {w,run,q}=await fixture(variants);
  try{
    const raw='3 Aquilon Terminators (200 pts)\n• 3x Shared gun';
    q('la').value=raw+'\n'+raw;
    await run('refreshMatches()');
    assert.equal(run('MATCH.a.found.length'),2);
    assert.ok(run('MATCH.a.found.every(e => !e.unit.weapons.length && e.choose.length===2)'));
    assert.equal(q('weapon-variants-a').querySelectorAll('button').length,4);
    await q('weapon-variants-a').querySelector('[data-variant="1"][data-choice="1"]').onclick();
    assert.equal(q('la').value,raw+'\n3 '+variants[1].name+' (200 pts)\n• 3x Shared gun');
    assert.equal(run('MATCH.a.found[1].unit.name'),variants[1].name);
    assert.equal(run('MATCH.a.found[1].pts'),200);
    assert.equal(run('MATCH.a.ambiguous.length'),1);
    assert.equal(run('MATCH.a.ambiguous[0].lineIndex'),0);
  }finally{w.close();}
});
test('A unique gear line or full name resolves the variant regardless of catalog order',()=>{
  const LP=require('../../web/listparse.js');
  for(const units of [variants,[...variants].reverse()]){
    const parse=text=>LP.parse({faction:'Blue',units},text);
    const raw='Aquilon Terminators';
    for(const line of [raw, raw+'\n• Shared gun',raw+'\n• Solarite Power Talons\n• Solarite Power Gauntlets']){
      const m=parse(line);
      assert.equal(m.found.length,1);
      assert.deepEqual(m.missed,[]);
      assert.deepEqual(m.found[0].unit.weapons,[]);
      assert.deepEqual(m.found[0].choose,m.ambiguous[0].choices);
      assert.deepEqual(m.ambiguous[0].choices,variants.map(u=>u.name));
    }
    for(const unit of units){
      assert.equal(parse(unit.name).found[0].unit.name,unit.name);
      assert.equal(parse(raw+'\n• 3x '+unit.weapons[0].name).found[0].unit.name,unit.name);
    }
  }
});
