"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Record = require("../../web/coach_record.js");

const pin = {sourceHash:"example",gameId:"40k-example",revisionId:"rev-one",mapRevision:"original",
  cutoffId:"start",eventId:"first-move"};
const hold = {kind:"hold",unitId:"wraiths",reply:"Check the Boyz across the objective."};
const move = {kind:"move",unitId:"wraiths",destination:{pos:[20,14]},objectiveId:"centre"};

function device(storage = local(), time = 40) {
  const store = Record.create({storage,now:() => time});
  store.init();
  return store;
}
function local() {
  const data = new Map();
  return {getItem:key => data.get(key) ?? null,setItem:(key, value) => data.set(key,value),removeItem:key => data.delete(key)};
}

test("alternatives stay private, independent and pinned to exact decisions and map revisions", () => {
  const storage = local(), store = device(storage);
  const before = store.record(), ref = {...pin}, plan = structuredClone(move);
  const branch = store.saveBranch("40k",ref,plan);
  assert.ok(branch?.id.startsWith("branch-"));
  ref.eventId = "later"; plan.destination.pos[0] = 0; branch.plan.destination.pos[1] = 0;
  const original = store.branches("40k",pin)[0];
  assert.deepEqual(original.ref,pin);
  assert.deepEqual(original.plan,move);
  assert.notEqual(store.saveBranch("40k",pin,hold).id,original.id);
  assert.equal(store.saveBranch("40k",pin,move).id,original.id);
  const reopened = device(storage);
  assert.equal(reopened.branches("40k",pin).length,2);
  assert.equal(reopened.branches("40k",{gameId:pin.gameId, revisionId:pin.revisionId}).length,2);
  for (const k of Object.keys(pin))
    assert.deepEqual(reopened.branches("40k",{...pin,[k]:"other"}),[]);
  assert.deepEqual(reopened.branches("aos",pin),[]);
  for (const k of ["attempts","exposure","games","profile"]) assert.deepEqual(reopened.record()[k],before[k]);
  assert.deepEqual(reopened.progress("40k").total,0);
});

test("invalid pins and damaged backups cannot move a plan or partially import another one", () => {
  const source = device(), fresh = device();
  const a = source.saveBranch("40k",pin,move);
  for (const bad of [{eventId:"start"},{eventId:"all"},{eventId:pin.cutoffId},{cutoffId:"all"},{sourceHash:""},{revisionId:undefined},{mapRevision:""}])
    assert.equal(source.saveBranch("40k",{...pin,...bad},hold),null);
  assert.equal(source.saveBranch("both",pin,hold),null);
  assert.equal(source.saveBranch("aos",pin,hold),null);
  assert.equal(source.saveBranch("40k",pin,{kind:"move",unitId:"wraiths",destination:{pos:[3,NaN]}}),null);
  assert.equal(source.saveBranch("40k",pin,{kind:"target",unitId:"wraiths"}),null);
  const backup = source.exportText();
  for (const mutate of [
    row => {row.ref.mapRevision = "map-other";},
    row => {row.plan.destination.pos[0]++;},
    row => {row.id = "other";},
    row => {row.created = -1;}
  ]) {
    const copy = JSON.parse(backup); mutate(copy.record.branches[a.id]);
    assert.equal(fresh.importText(JSON.stringify(copy)).ok,false);
    assert.deepEqual(fresh.branches("40k"),[]);
  }
  const old = JSON.parse(backup); delete old.record.branches;
  assert.equal(fresh.importText(JSON.stringify(old)).ok,true);
  for (let n = 0; n < 2; n++) assert.equal(fresh.importText(backup).ok,true);
  assert.deepEqual(fresh.branches("40k"),[a]);
});

test("other tabs and device-only saves retain earlier alternatives, including on quota failure", () => {
  const storage = local(), first = device(storage), second = device(storage);
  first.saveBranch("40k",pin,hold);
  second.saveBranch("40k",pin,move);
  const third = device(storage);
  assert.equal(third.branches("40k",pin).length,2);
  const setItem = storage.setItem;
  storage.setItem = () => { throw Error("Quota reached"); };
  const changed = {...move,destination:{region:"left"}};
  assert.ok(third.saveBranch("40k",pin,changed));
  assert.equal(third.status().local,false);
  assert.equal(third.savedLabel(),"Session only");
  assert.equal(third.branches("40k",pin).length,3);
  assert.equal(device(storage).branches("40k").length,2);
  assert.equal(JSON.parse(third.exportText()).record.branches[third.saveBranch("40k",pin,changed).id].plan.destination.region,"left");
  storage.setItem = setItem;
  third.saveBranch("40k",pin,changed);
  assert.equal(device(storage).branches("40k").length,3);
});

test("private sync preserves concurrent alternatives and retries interrupted writes", async () => {
  const docs = new Map(), user = {id:async () => "test"};
  let allow = true;
  const db = {collection(path) {
    assert.equal(path,"data/users/test");
    return {
      get:async () => ({docs:[...docs].map(([id,value]) => ({id,data:() => structuredClone(value)}))}),
      doc:id => ({
        set:async value => { if (!allow && id.startsWith("branch-")) throw Error("Offline"); docs.set(id,structuredClone(value)); },
        delete:async () => docs.delete(id)
      })
    };
  }};
  const first = device(), second = device();
  await Promise.all([first.connect(db,user), second.connect(db,user)]);
  const a = first.saveBranch("40k",pin,hold), b = second.saveBranch("40k",pin,move);
  await new Promise(done => setImmediate(done));
  assert.ok(docs.has(a.id) && docs.has(b.id));
  assert.ok(!("branches" in docs.get("profile")));
  allow = false;
  const c = first.saveBranch("40k",pin,{...hold,assumption:"The screen holds."});
  await new Promise(done => setImmediate(done));
  assert.equal(first.status().remote,"error");
  assert.ok(!docs.has(c.id) && first.branches("40k").some(row => row.id === c.id));
  allow = true;
  await first.connect(db,user);
  assert.ok(docs.has(c.id));
  const restored = device();
  await restored.connect(db,user);
  assert.deepEqual(new Set(restored.branches("40k",pin).map(row => row.id)),new Set([a.id,b.id,c.id]));
  restored.eraseAll();
  await new Promise(done => setImmediate(done));
  assert.ok(![...docs.keys()].some(k => k.startsWith("branch-")));
  const fresh = device();
  await fresh.connect(db,user);
  assert.deepEqual(fresh.branches("40k"),[]);
});
