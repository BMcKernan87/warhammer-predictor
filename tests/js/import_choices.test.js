// Real selectors and inline application logic with synthetic rules, no network or boot.
const {test}=require('node:test'), assert=require('node:assert/strict');
const {JSDOM}=require('jsdom'),fs=require('node:fs');
const read=f=>fs.readFileSync(require.resolve('../../web/'+f),'utf8');
const html=read('index.html'),inline=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).find(s=>s.includes('function renderPlan'));
const X=require('./fixtures/ab_roster');
async function fixture(units=[X.gunline]){
  const {window:w}=new JSDOM(html,{runScripts:'outside-only'});
  w.eval(read('listparse.js'));
  w.rules={faction:'Blue',units,detachments:[{name:'First',dp:1},{name:'Second',dp:2}]};
  w.eval(inline.slice(0,inline.lastIndexOf('window.addEventListener("hashchange", route);'))+'\nwindow.run=code=>eval(code)');
  const run=w.run,q=id=>w.document.getElementById(id);
  run(`GAME="40k";IDX={"40k":{factions:[rules]}};
    rulesFor=async()=>rules;rulesExtra=async()=>null;alliesFor=async()=>[];ufwLoad=async()=>{};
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
