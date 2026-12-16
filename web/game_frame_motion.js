/* A bounded, opt-in second look at a missed local comparison. Look for
 * a lift and a later deposit, with a temporary obstruction in between.
 * No identities, scores, timestamps from other steps or labelled boxes. */
(function (root) {
  "use strict";
  const unknown = reason => ({point:null,reason});
  const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;
  function times(start,end) {
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 ||
        end-start < 1.5 || end-start > 15) return [];
    const n = Math.ceil((end-start)*2);
    const values = Array.from({length:n-1},(_,i) => +(start+(i+1)*(end-start)/n).toFixed(3));
    return values.every((v,i) => v > (i ? values[i-1] : start) && v < end) ? values : [];
  }

  // Mean absolute error in RGB levels. The cutoffs here are heuristics
  // for small previews, never probabilities of a correct identification.
  const diff = (a,b,i,j=i) => (Math.abs(a[i]-b[j]) + Math.abs(a[i+1]-b[j+1]) +
    Math.abs(a[i+2]-b[j+2])) / 3;
  function colour(data,indices) {
    const rgb = [0,0,0];
    for (const i of indices) for (let k=0;k<3;k++) rgb[k] += data[i+k];
    return rgb.map(n=>n/indices.length);
  }
  function change(first,second,indices) {
    let total = 0;
    for (const i of indices) total += diff(first,second,i);
    return total/indices.length;
  }

  // Bridge one missing pixel along a row or column (painted stripes,
  // highlights) when grouping the appearance mask. A cluster can
  // change shape between views. Its centre need not be the same model.
  function groups(mask,w,h) {
    const result = [];
    for (let p=0;p<mask.length;p++) {
      if (!mask[p]) continue;
      const pixels = [p];
      mask[p] = 0;
      for (let i=0;i<pixels.length;i++) {
        const x = pixels[i]%w, y = Math.floor(pixels[i]/w);
        for (let dy=-2;dy<=2;dy++) for (let dx=-2;dx<=2;dx++) {
          if (Math.abs(dx)+Math.abs(dy)>2) continue;
          if (x+dx < 0 || x+dx >= w || y+dy < 0 || y+dy >= h) continue;
          const q = pixels[i]+dy*w+dx;
          if (mask[q]) { mask[q] = 0; pixels.push(q); }
        }
      }
      if (pixels.length >= 8) result.push(pixels);
    }
    return result;
  }

  function recover(frames,point,board=[0,0,1,1]) {
    const bad = () => unknown("Use complete, matching previews and a mark on the same overhead board.");
    if (!Array.isArray(frames) || frames.length<4 || frames.length>31 ||
        !Array.isArray(point) || point.length!==2 || !fraction(point[0]) || !fraction(point[1]) ||
        !Array.isArray(board) || board.length!==4 || !board.every(fraction)) return bad();
    const [l,t,r,b] = board;
    if (!(r-l >= .1-Number.EPSILON && b-t >= .1-Number.EPSILON) ||
        point[0]<l || point[0]>r || point[1]<t || point[1]>b) return bad();
    const w = 240, h = frames[0]?.height;
    if (!Number.isInteger(h) || h<60 || h>480) return bad();
    const left = Math.ceil(l*w), top = Math.ceil(t*h), right = Math.floor(r*w), bottom = Math.floor(b*h);
    const sx = Math.floor(point[0]*w), sy = Math.floor(point[1]*h);
    if (sx-2<left || sx+2>=right || sy-2<top || sy+2>=bottom) return bad();
    const data = [];
    for (const frame of frames) {
      const d = frame?.data;
      if (frame?.width!==w || frame.height!==h || !ArrayBuffer.isView(d) ||
          Object.prototype.toString.call(d)!=="[object Uint8ClampedArray]" || d.length!==w*h*4) return bad();
      for (let i=3;i<d.length;i+=4) if (d[i]!==255) return bad();
      if (data.length) {
        let changed = 0;
        for (let y=top;y<bottom;y++) for (let x=left;x<right;x++)
          if (diff(d,data[0],4*(y*w+x)) > 24) changed++;
        if (changed > (right-left)*(bottom-top)*.3)
          return unknown("Too much of the board changed during the interval. Check for a camera cut.");
      }
      data.push(d);
    }
    const first = data[0], last = data.at(-1), prior = data.at(-2);
    function patch(x,y,radius) {
      const indices = [];
      for (let v=Math.max(top,y-radius);v<=Math.min(bottom-1,y+radius);v++)
        for (let u=Math.max(left,x-radius);u<=Math.min(right-1,x+radius);u++) indices.push(4*(v*w+u));
      return indices;
    }
    // Require a settled departure and a transient shape near each end.
    // Two different endpoint photographs alone cannot establish a carry.
    const mark = patch(sx,sy,2), source = patch(sx,sy,7);
    const token = colour(first,mark), ground = colour(last,mark);
    const contrast = diff(token,ground,0);
    if (contrast < 35 || change(prior,last,mark)>15 ||
        source.filter(i=>diff(first,last,i)>24).length > source.length*.75)
      return unknown("The original spot did not clearly empty. Check whether it is still covered.");
    let lift = 1;
    for (let i=1;i<data.length-1;i++) if (change(data[i],first,mark)<30) lift = i+1;
    function transient(area,from,until) {
      for (let k=from;k<until;k++) {
        let count = 0;
        for (const i of area)
          if (diff(data[k],first,i)>18 && diff(data[k],last,i)>18 && ++count>=area.length*.14) return true;
      }
      return false;
    }
    if (lift >= data.length-2 || !transient(source,Math.max(1,lift-1),Math.min(lift+3,data.length-1)))
      return unknown("No clear pickup near the mark. Check the intervening views.");

    // Search only for new, settled pixels similar to the lifted patch.
    // Earlier unobstructed samples can reveal a destination that was
    // covered in the first view. Do not accept a colour seen just once.
    const mask = new Uint8Array(w*h);
    for (let y=top;y<bottom;y++) for (let x=left;x<right;x++) {
      const p = y*w+x, i = 4*p;
      if (diff(last,token,i,0)>30 || diff(last,prior,i)>17) continue;
      let clear = false;
      for (let j=0;j<Math.min(lift+3,data.length-2);j++) {
        const visible = diff(data[j],last,i)>Math.max(32,.68*contrast) &&
          diff(data[j],ground,i,0)<52 && diff(data[j],token,i,0)>38;
        if (visible && clear) { mask[p]=1; break; }
        clear = visible;
      }
    }
    const candidates = [];
    for (const pixels of groups(mask,w,h)) {
      if (pixels.length>250) continue;
      const x = Math.round(pixels.reduce((s,p)=>s+p%w,0)/pixels.length);
      const y = Math.round(pixels.reduce((s,p)=>s+Math.floor(p/w),0)/pixels.length);
      if (Math.hypot(x-sx,y-sy)<6) continue;
      const indices = pixels.map(p=>p*4);
      // The destination must settle after the lift. Reject an earlier
      // identical cluster even if something passes over it later.
      const delta = data.map(d=>change(d,last,indices));
      const arrival = delta.findIndex((v,k)=>v<18 && delta[k+1]<18);
      if (arrival<=lift || delta.slice(arrival).some(v=>v>32) ||
          !transient(patch(x,y,6),lift,arrival)) continue;
      candidates.push([(x+.5)/w,(y+.5)/h]);
    }
    if (candidates.length!==1) return unknown(candidates.length ?
      "Several possible placements. Check the squad and mark it yourself." :
      "No distinct later placement. Inspect the views or leave the unit unresolved.");
    return {point:candidates[0],reason:"Possible placement after an obstruction. Verify the same squad and its final position."};
  }
  const api = {recover,times};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameFrameMotion = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
