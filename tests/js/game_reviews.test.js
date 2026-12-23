"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom"), S = require("../../web/game_stepper.js"), R = require("../../web/game_record.js");
const {create} = require("../../web/game_reviews.js");
const storage = () => new JSDOM("",{url:"https://example.invalid"}).window.localStorage;
const game = {id:"legacy",game:"aos",armies:{A:{faction:"Orruk Warclans",list:["Brutes"]},B:{faction:"Soulblight Gravelords",list:["Blood Knights"]}},
  events:[{unit:"Brutes",event:"hold",phase:"Hero",round:1,side:"A"},{unit:"Brutes",event:"moves",phase:"Movement",round:1,side:"A"}]};
const step = S.steps(game)[1];
function fix(v) {
  return {board:null,observations:[{subjectId:S.view(game,1).frame.units[0].id,kind:"position",value:v,
    evidence:"Synthetic note",provenance:"user-estimate",precision:"region"}]};
}
const region = (s,i=1) => S.view(s.reviewed(),i).frame.units[0].region;
test("legacy replay, undo/redo, reopening, unknown movement and backup retain the same pin", async()=>{
  const local = storage(), store = create(local), a = store.session(game);
  await a.save(fix("left"),step);
  assert.equal(region(a,0),null); assert.equal(region(a),"left"); assert.equal(region(a,2),null);
  await a.undo(); assert.equal(region(a),null);
  await a.redo(); assert.equal(region(a),"left");
  const b = create(local).session(game);
  assert.equal(b.current.id,a.current.id);
  assert.equal(region(b),"left");
  assert.equal(region(store.session({...game,id:"another"})),null);
  const other = create(storage()), {record} = await other.restore(b.backup());
  assert.deepEqual(other.session(record).ref,b.ref);
  assert.equal(region(other.session(record)),"left");
  await other.restore(b.backup());
  assert.equal(other.heads(record).length,1);
  assert.equal(other.records().length,1);
  await assert.rejects(other.restore(b.backup().replace("Brutes","Error")));
  assert.equal(other.records().length,1);
});
test("stale tabs cannot overwrite edits; restoring an independent copy is recoverable",async()=>{
  const local = storage(), x = create(local), y = create(local);
  const a = x.session(game), b = y.session(game);
  await a.save(fix("left"),step);
  assert.throws(()=>b.save(fix("right"),step),/newer/);
  const c = create(storage()).session(game);
  await c.save(fix("right"),step);
  await x.restore(c.backup());
  const d = x.session(game);
  assert.equal(d.versions().length,2);
  assert.equal(region(d),null);
  d.select(d.versions().find(v=>v.id===a.current.id));
  assert.equal(region(d),"left");
  await d.resolve(d.current);
  assert.equal(y.heads(game).length,1);
  assert.equal(region(y.session(game)),"left");
});
test("two devices keep independent heads and sync only private corrections",async()=>{
  const remote = new Map(), db = {collection:path=>{
    assert.equal(path,"data/users/test");
    return {get:async()=>({docs:[...remote].map(([id,row])=>({id,data:()=>row}))}),
      doc:id=>({set:async v=>remote.set(id,v)})};
  }};
  const user = {id:async()=>"test"}, a = create(storage()), b = create(storage());
  await Promise.all([a.connect(db,user),b.connect(db,user)]);
  await a.session(game).save(fix("left"),step);
  await b.session(game).save(fix("right"),step);
  assert.equal(remote.size,2);
  assert.doesNotMatch(JSON.stringify([...remote]),/Blood Knights/);
  await a.refresh(); assert.equal(a.heads(game).length,2);
  const c = a.session(game);
  await c.resolve(c.versions()[0]); await b.refresh();
  assert.equal(b.heads(game).length,1);
  assert.equal(region(b.session(game)),region(c));
});
test("session-only storage is explicit and corrections migrate only to matching source actions",async()=>{
  const store = create(null), g = {...game,source_hash:"original"}, state = store.session(g);
  assert.match(await state.save(fix("left"),step),/Session only/);
  const next = {...g,events:[{...g.events[0],event:"wait"},...g.events]};
  await store.carry(g,next); assert.equal(region(store.session(next),2),"left");
  assert.match(await store.carry(g,{...g,events:[]}),/unmatched/);
  assert.equal(region(state),"left");
});
test("board assumptions require matching game and origin and cannot legitimize orphan points",()=>{
  const edits = {board:{game:"aos",orientation:"upper-left",width:50,height:36,evidence:"Synthetic dimensions"},observations:[]};
  assert.equal(R.validate(game,edits).spatial.width,50);
  for (const b of [{game:"40k"},{orientation:"right"}])
    assert.throws(()=>R.validate(game,{...edits,board:{...edits.board,...b}}));
  assert.throws(()=>R.validate({...game,events:[{...step,spatial:{to:[1,2]}}]},edits));
});
test("a bookmarked cutoff reopens the pinned map after a newer edit and on a fresh device",async()=>{
  const coach = require("../../web/coach_record.js").create({storage:storage()});
  coach.init();
  const store = create(storage()), a = store.session(game);
  await a.save(fix("left"),step);
  const original = a.backup(), pin = S.reference(game,game.events[1],a.current.id);
  coach.bookmarkReplay(game.game,pin);
  await a.save(fix("right"),step);
  const [saved] = coach.replayBookmarks(pin.revisionId);
  assert.deepEqual(saved,pin);
  assert.equal(region(a),"right");
  assert.ok(a.pinned(pin.mapRevision));
  assert.equal(region(a),"left");
  const b = create(storage()), {record} = await b.restore(original);
  assert.ok(b.session(record).pinned(pin.mapRevision));
  assert.equal(b.session(record).pinned("missing"),false);
});
test("undoing the first board edit retains a bookmarked empty revision through repeated restores",async()=>{
  const source={...game,game:"40k",source_hash:"source"};
  const state=create(storage()).session(source);
  await state.save({board:{game:"40k",width:60,height:44,orientation:"upper-left",evidence:"Synthetic board"},observations:[]},step);
  await state.undo();
  const pin=S.reference(source,source.events[1],state.current.id);
  const archive=state.backup(),store=create(storage());
  const {record}=await store.restore(archive);
  await store.restore(archive);
  assert.equal(store.heads(record).length,1);
  const review=store.session(record);
  assert.ok(review.pinned(pin.mapRevision));
  assert.deepEqual(review.current.edits,R.empty());
  assert.equal(S.steps(review.reviewed())[2].eventId,pin.eventId);
  const changed=JSON.parse(archive);
  changed.edits.board={game:"40k",width:60,height:44,orientation:"upper-left",evidence:"New board"};
  await assert.rejects(store.restore(JSON.stringify(changed)),/different replay/);
  assert.deepEqual(review.current.edits,R.empty(),"the saved copy is kept");
});
