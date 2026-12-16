/* Synthetic overhead clips. Only the reduced pixels and times are passed
 * to the scan. Neither the game nor the expected marks are inputs. */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {scan} = require("../../web/game_frame_scan.js");
const width = 240, height = 135, board = [.15,.08,.85,.92];
const cloth = new Uint8ClampedArray(width*height*4);
for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
  const wall = (x%38<5 && y%37<23) || (y%37<4 && x%38<22);
  const shade = (x*13+y*23+x*y)%19 + (wall ? 65 : 0);
  cloth.set([204-shade,168-shade,112-shade,255],4*(width*y+x));
}
const first = {from:[63,57],to:[167,64],lift:5};
const second = {from:[179,93],to:[94,98],lift:20};
function clip({moves=[first],cut,hover=false,overlay=false}={}) {
  const reads = [], progress = [];
  function image(seconds) {
    const data = cloth.slice();
    function disc([x,y],colour,r=5) {
      for (let i=-r;i<=r;i++) for (let j=-r;j<=r;j++)
        if (i*i+j*j<=r*r) data.set([...colour,255],4*((y+i)*width+x+j));
    }
    const paint = [26,45,76];
    disc([108,41],paint); // A stationary lookalike.
    for (const {from,to,lift} of moves) {
      const elapsed = seconds-lift;
      if (elapsed<0 || hover) disc(from,paint);
      else if (elapsed>5) disc(to,paint);
      if (elapsed>=0 && elapsed<=5) {
        const hand = from.map((v,i)=>Math.round(v+(to[i]-v)*elapsed/5));
        disc(hand,[249,146,169],13);
      }
    }
    if (seconds===cut) data.fill(255);
    if (overlay) {
      // Moving broadcast panels outside the marked rectangle, even
      // during a cut. They cannot establish a view of the tabletop.
      const panel = seconds%2>=1 ? 32 : 240;
      for (let y=0;y<height;y++) for (let x=0;x<width;x++)
        if (x<36 || x>=204 || y<10 || y>=125) data.set([panel,190,255-panel,255],4*(y*width+x));
    }
    return {width,height,seconds,data,hash:"private frame digest",canvas:{preview:true}};
  }
  const reader = {kind:"video",duration:900,async read(t) {
    reads.push(t);
    return image(t);
  }};
  const input = {reader,reference:image(0),board,start:1,end:15,limit:15,
    onProgress:status=>progress.push({...status})};
  return {input,reads,progress};
}

function expectMove(row,expected) {
  assert.deepEqual(Object.keys(row).sort(),["end","from","start","to"]);
  assert.ok(Number.isFinite(row.start) && row.start<expected.lift);
  assert.ok(Number.isFinite(row.end) && row.end>expected.lift+5);
  for (const key of ["from","to"]) {
    const [x,y] = row[key], [cx,cy] = expected[key];
    assert.equal(row[key].length,2);
    assert.ok(Number.isFinite(x) && Number.isFinite(y));
    assert.ok(Math.hypot(width*x-cx,height*y-cy)<=5,`${key} should mark the disc in the full image`);
  }
}

for (const game of ["40k","aos"]) test(game+" · one review interval for a lift, carry and settled placement",async()=>{
  const move = game==="40k" ? first : {...first,from:first.to,to:first.from};
  const {input,reads,progress} = clip({moves:[move],overlay:true});
  const original = input.reference.data.slice();
  const result = await scan(input);
  assert.deepEqual(Object.keys(result).sort(),["candidates","samples","skipped","truncated"]);
  assert.equal(result.candidates.length,1,"Do not queue each overlapping window separately");
  const [row] = result.candidates;
  expectMove(row,move);
  assert.ok(row.start>=input.start && row.end<=input.limit);
  assert.equal(result.skipped,0);
  assert.equal(result.truncated,false);
  assert.equal(result.samples,15);
  assert.deepEqual(reads,Array.from({length:15},(_,i)=>i+1));
  assert.deepEqual(progress.at(-1),{done:15,total:15});
  assert.ok(progress.every((p,i)=>p.total===15 && (i===0 || p.done>progress[i-1].done)));
  assert.deepEqual(input.reference.data,original);
});

test("keep two cropped endpoints out of the queue",async()=>{
  const {input} = clip({moves:[{from:[72,17],to:[153,17],lift:5}]});
  assert.deepEqual((await scan(input)).candidates,[]);
});

test("separate carries are queued in time order",async()=>{
  const {input} = clip({moves:[first,second]});
  const result = await scan({...input,end:30,limit:null});
  assert.equal(result.candidates.length,2);
  expectMove(result.candidates[0],first);
  expectMove(result.candidates[1],second);
  assert.ok(result.candidates[0].end<result.candidates[1].start);
});

test("a single missing overhead view breaks continuity without hiding later moves",async()=>{
  const {input} = clip({moves:[first,second],cut:8,overlay:true});
  const result = await scan({...input,end:30,limit:30});
  assert.ok(result.skipped>=1);
  assert.equal(result.candidates.length,1);
  expectMove(result.candidates[0],second);
  assert.ok(result.candidates[0].start>8);
});

test("static views, changing margins and a hand passing over an unmoved disc yield no candidates",async()=>{
  for (const options of [{moves:[]},{moves:[],overlay:true},{hover:true}]) {
    const {input} = clip(options);
    const result = await scan(input);
    assert.deepEqual(result.candidates,[]);
    assert.equal(result.skipped,0);
  }
});

test("fractional boundaries and the exact replay ceiling are respected",async()=>{
  // Decimal inputs can round below a four-second span or above the
  // final allowed time when incremented in floating point.
  for (const [start,end] of [[4.375,8.375],[.004,4.004],[.137,4.137],[.137,5.137]]) {
    const {input,reads} = clip({moves:[]});
    await scan({...input,start,end,limit:end});
    assert.equal(reads.length,Math.round(end-start)+1);
    assert.equal(reads.at(-1),end);
    assert.ok(reads.every((t,i)=>t>=start && t<=end && Math.abs(t-(start+i))<1e-9));
  }
});

test("a ten-minute selection fits the 601-sample budget, including both endpoints",async()=>{
  const {input,reads} = clip({moves:[]});
  const controller = new AbortController();
  let firstProgress;
  await assert.rejects(scan({...input,start:16.089,end:616.089,limit:616.089,
    signal:controller.signal,onProgress:row=>{
      firstProgress=row;
      controller.abort();
    }}),{name:"AbortError"});
  assert.deepEqual(firstProgress,{done:1,total:601});
  assert.deepEqual(reads,[16.089]);
});

test("invalid interior samples break continuity even when valid endpoints look like a move",async()=>{
  for (const damage of [
    f=>{ f.seconds+=1; },
    f=>{ f.data[4*(70*width+110)+3]=0; },
    f=>{ f.data=f.data.subarray(4); }
  ]) {
    const {input} = clip();
    const read = input.reader.read;
    input.reader.read = async t=>{
      const frame = await read(t);
      if (t===8) damage(frame);
      return frame;
    };
    const result = await scan(input);
    assert.equal(result.skipped,1);
    assert.deepEqual(result.candidates,[]);
  }
});

test("a failed seek exposes neither a partial queue nor the local error details",async()=>{
  const {input,reads} = clip();
  const read = input.reader.read;
  input.reader.read = async t=>{
    if (t===14) throw new Error("private.mp4");
    return read(t);
  };
  await assert.rejects(scan(input),err=>err.name==="ScanError" && !err.message.includes("private.mp4"));
  assert.equal(reads.at(-1),13);
});

test("invalid ranges, future views and broken references fail before any seek",async()=>{
  const {input,reads} = clip();
  const {reader,reference} = input;
  const transparent = reference.data.slice();
  transparent[4*(70*width+110)+3]=0;
  for (const invalid of [
    {start:-1},{start:"1"},{start:NaN},{end:Infinity},{end:4.999},{end:0},
    {start:1,end:601.001,limit:null},{end:reader.duration,start:reader.duration-10,limit:null},
    {limit:14.999},{limit:NaN},{limit:"15"},{reference:{...reference,seconds:15.001}},
    {reader:{...reader,kind:"image"}},{reader:{...reader,duration:Infinity}},
    {board:[.5,0,.5,1]},{board:[0,0,1,NaN]},{board:[0,0,1,1.1]},{board:Array(4)},
    {reference:null},{reference:{...reference,width:239}},{reference:{...reference,data:transparent}},
    {reference:{...reference,data:reference.data.slice().fill(255)}},
    {reference:{...reference,data:reference.data.subarray(4)}},
    {reference:{...reference,data:new Uint8Array(reference.data)}}
  ]) {
    await assert.rejects(scan({...input,...invalid}),{name:"ScanError"});
    assert.deepEqual(reads,[]);
  }
});

test("cancelling before the scan or during any seek discards the entire queue",async()=>{
  for (const stop of [0,8,15]) {
    const {input,reads} = clip();
    const controller = new AbortController();
    const read = input.reader.read;
    input.reader.read = async t=>{
      const frame = await read(t);
      if (t===stop) controller.abort();
      return frame;
    };
    if (stop===0) controller.abort();
    await assert.rejects(scan({...input,signal:controller.signal}),{name:"AbortError"});
    assert.equal(reads.length,stop);
  }
});
