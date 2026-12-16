/* Invented, fixed-camera sequences. Only pixels and a previous mark reach
 * the tracker. Neither the game system nor the target is an input. */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {match} = require("../../web/game_frame_match.js");
const {recover,times} = require("../../web/game_frame_motion.js");
const {check} = require("../../web/game_frame_identity.js");

const width = 240, height = 135, board = [.18,.08,.82,.92];
const normal = ([x,y]) => [x/width,y/height];
function scene(game, kind = "move") {
  const reverse = game === "aos";
  const source = [reverse ? 177 : 63,53], target = [reverse ? 88 : 152,76];
  const colour = reverse ? [43,74,44] : [27,46,79];
  const ground = new Uint8ClampedArray(width*height*4);
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    // Different cloth under the two endpoints defeats the fixed patch.
    const shade = (x*13 + y*29 + x*y)%17 + (x < width/2 ? 0 : 43);
    ground.set([203-shade,164-shade,119-shade,255],4*(y*width+x));
  }
  const frames = Array.from({length:13}, (_,i) => {
    const data = ground.slice();
    function disc([x,y],rgb,r=5) {
      for (let v=-r; v<=r; v++) for (let u=-r; u<=r; u++) {
        if (u*u+v*v > r*r) continue;
        const ink = r===5 && u===-2 ? [97,90,76] : rgb;
        data.set([...ink,255],4*((y+v)*width+x+u));
      }
    }
    disc([106,104],colour); // A similar model that never moves.
    const instant = kind==="instant";
    if (i<=(instant ? 5 : 3) || kind==="remains") disc(source,colour);
    if (i>=(instant ? 6 : 8) || (kind==="early" && i>=1)) {
      disc(target,kind==="unrelated" ? [203,53,183] : colour);
      if (kind==="duplicate") disc([target[0],target[1]-28],colour);
    }
    // Lift and carry. The original model is entirely hidden in the middle.
    if (!instant && i>=3 && (i<=8 || kind==="hidden")) {
      const t = Math.min(1,(i-3)/5);
      const hand = source.map((v,k) => Math.round(v+t*(target[k]-v)));
      disc(hand,[234,157,132],14);
      if (kind==="duplicate") disc([hand[0],hand[1]-28],[234,157,132],14);
    }
    if (kind==="cut" && i===6) data.fill(255);
    return {width,height,data};
  });
  return {frames,point:normal(source),target};
}

function reject(frames,point,bounds=board) {
  const result = recover(frames,point,bounds);
  assert.equal(result.point,null,result.reason);
  assert.ok(result.reason);
}

test("sample times stay inside the selected interval, including at both duration limits", () => {
  for (const [a,b] of [[0,1.5],[2.375,8.375],[4.4,10.61],[12,27]]) {
    const t = times(a,b);
    assert.ok(t.length>0 && t.length<=29);
    assert.ok(t.every((v,i)=>Number.isFinite(v) && v>(i ? t[i-1] : a) && v<b));
  }
  assert.equal(times(0,6).length,11);
  for (const [a,b] of [[0,1.49],[.5,15.51],[8,7],[2,2],[-1,3],["1",5],[0,Infinity],[NaN,3]])
    assert.deepEqual(times(a,b),[]);
});

for (const game of ["40k","aos"]) test(game+" · a lifted model reappears on different ground", () => {
  const {frames,point,target} = scene(game);
  const before = structuredClone(frames);
  assert.equal(match(frames[0],frames.at(-1),point).point,null);
  const result = recover(frames,point,board);
  assert.ok(result.point,result.reason);
  const [x,y] = result.point;
  assert.ok(Math.hypot(x*width-target[0],y*height-target[1])<=5,"Hint must hit the moved model");
  assert.deepEqual(frames,before);
});

// Early appearance, an instant swap and an intervening cut give the same
// endpoints as the positive example. Only their middle frames differ.
for (const game of ["40k","aos"]) test(game+" · recover a visible lift with a stationary second mark", () => {
  for (const kind of ["move","cut","early","duplicate"]) {
    const {frames,point,target} = scene(game,kind);
    const result = check(frames,point,board,normal([106,104]));
    if (kind!=="move") {
      assert.equal(result.point,null,kind);
      continue;
    }
    assert.ok(result.moved,result.reason);
    assert.equal(result.cut,false);
    assert.ok(Math.hypot(result.point[0]*width-target[0],result.point[1]*height-target[1])<=5);
  }
});

for (const kind of ["cut","early","instant","hidden","duplicate","remains","unrelated"])
  test("no suggestion · "+kind, () => {
    const {frames,point} = scene("40k",kind);
    reject(frames,point);
  });

test("both marks must be on the board and the board must be valid", () => {
  const {frames,point} = scene("40k");
  for (const invalid of [null,[],[0,0,1,NaN],[.8,.2,.3,.9],[0,0,.5,1],[.4,0,1,1]])
    reject(frames,point,invalid);
  for (const invalid of [null,[0,0],[1,1],[NaN,.5],[.3],Array(2),[".25",.4]])
    reject(frames,invalid);
});

test("reject incomplete, oversized or transparent sequences, including bad interior samples", () => {
  const {frames,point} = scene("40k");
  for (const invalid of [null,[],[frames[0],frames.at(-1)],Array(32).fill(frames[0])])
    reject(invalid,point);
  const f = frames[6];
  const transparent = structuredClone(f);
  transparent.data[4*(70*width+100)+3] = 0;
  for (const invalid of [null,{},transparent,{...f,width:height,height:width},
    {...f,data:f.data.subarray(4)},{...f,data:Array(f.data.length)}]) {
    const altered = frames.slice();
    altered[6] = invalid;
    reject(altered,point);
  }
});
