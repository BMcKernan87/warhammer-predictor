/* Optional local checks for a fixed overhead view. A returning patch
 * supports a position for review. An off-camera swap is unobservable. */
(function (root) {
  "use strict";
  const width = 240;
  const fraction = v => Number.isFinite(v) && v>=0 && v<=1;
  const valid = p => Array.isArray(p) && p.length===2 && fraction(p[0]) && fraction(p[1]);
  const heightOK = h => Number.isInteger(h) && h>=60 && h<=480;
  function separated(a,b,height) {
    return valid(a) && valid(b) && heightOK(height) &&
      Math.hypot((a[0]-b[0])*width,(a[1]-b[1])*height) >= 10-1e-9;
  }
  function times(start,end) {
    if (!Number.isFinite(start) || !Number.isFinite(end) || start<0) return [];
    const duration = end-start;
    if (duration<1.5 || duration>90) return [];
    const count = Math.min(30,Math.ceil(duration*2));
    const ts = Array.from({length:count-1},(_,i)=>+(start+(i+1)*duration/count).toFixed(3));
    return ts.every((v,i)=>v>(i ? ts[i-1] : start) && v<end) ? ts : [];
  }
  const diff = (a,b,i,j=i) => (Math.abs(a[i]-b[j])+Math.abs(a[i+1]-b[j+1])+Math.abs(a[i+2]-b[j+2]))/3;
  const offset = (x,y) => 4*(y*width+x);
  const centre = (p,h) => [Math.floor(p[0]*width),Math.floor(p[1]*h)];

  // Match distributed edges in the original tabletop. Ignore broadcast
  // margins and both marks so neither can establish camera registration.
  function landmarks(first,rect,marks) {
    const [l,t,r,b] = rect;
    const zones = Array.from({length:12},()=>[]);
    for (let y=t;y<b-1;y++) for (let x=l;x<r-1;x++) {
      if (marks.some(([u,v])=>Math.abs(x-u)<=8 && Math.abs(y-v)<=8)) continue;
      const i = offset(x,y);
      if (Math.max(diff(first,first,i,i+4),diff(first,first,i,i+4*width)) < 15) continue;
      zones[Math.floor((x-l)*4/(r-l))+4*Math.floor((y-t)*3/(b-t))].push(i);
    }
    return zones.filter(zone=>zone.length>=12);
  }
  function registered(first,data,zones) {
    let support = 0;
    for (const zone of zones) {
      let same = 0;
      for (const i of zone) if (diff(first,data,i)<=24) same++;
      if (same>=zone.length*.6) support++;
    }
    return support>=Math.max(4,zones.length*.6);
  }

  // Compare the centre as well as its surroundings. A distinctive wall
  // beside an empty base should not count as a returning miniature.
  function patch(first,[x,y]) {
    const pos = offset(x,y), indices = [];
    const avg = [0,0,0];
    for (let j=-5;j<=5;j++) for (let k=-5;k<=5;k++) {
      const i=offset(x+k,y+j);
      indices.push(i);
      for (let c=0;c<3;c++) avg[c]+=first[i+c]/121;
    }
    const spread = indices.reduce((s,i)=>s+diff(first,avg,i,0),0)/121;
    function fits(data,at=pos,threshold=15) {
      let sum=0,core=0;
      for (let dy=-5;dy<=5;dy++) for (let dx=-5;dx<=5;dx++) {
        const d=offset(dx,dy), error=diff(first,data,pos+d,at+d);
        sum+=error;
        if (Math.abs(dx)<=2 && Math.abs(dy)<=2) core+=error;
        if (sum>threshold*121 || core>threshold*25) return false;
      }
      return true;
    }
    return {spread,fits};
  }
  function unexpected(reference,data,rect,marks) {
    const [l,t,r,b] = rect;
    for (let y=t+5;y<b-5;y++) for (let x=l+5;x<r-5;x++) {
      if (!reference.fits(data,offset(x,y),8)) continue;
      if (!marks.some(([u,v])=>Math.max(Math.abs(x-u),Math.abs(y-v))<=5)) return true;
    }
    return false;
  }
  // Two near-identical paint schemes can pass both local tolerances
  // even when their centres fit the opposite assignments more closely.
  function prefersSwap(first,last,[a,b]) {
    const i=offset(...a), j=offset(...b);
    let aligned=0,swapped=0;
    for (let y=-2;y<=2;y++) for (let x=-2;x<=2;x++) {
      const u=i+offset(x,y), v=j+offset(x,y);
      aligned+=diff(first,last,u)+diff(first,last,v);
      swapped+=diff(first,last,u,v)+diff(first,last,v,u);
    }
    return aligned-swapped>2*25*4;
  }

  function check(frames,point,board=[0,0,1,1],other=null) {
    let away=0,returned=null;
    const result = (point,reason,moved=false) => ({point,reason,moved,cut:away>0,away,returned});
    const bad = () => result(null,"Check the frame dimensions, board edges and separate squad marks.");
    if (!Array.isArray(frames) || frames.length<4 || frames.length>31 || !valid(point) ||
        !Array.isArray(board) || board.length!==4 || !board.every(fraction)) return bad();
    const h=frames[0]?.height;
    if (!heightOK(h) || (other!==null && !separated(point,other,h))) return bad();
    const [l,t,r,b]=board;
    if (!(r-l>=.1-Number.EPSILON && b-t>=.1-Number.EPSILON)) return bad();
    const rect=[Math.ceil(l*width),Math.ceil(t*h),Math.floor(r*width),Math.floor(b*h)];
    const marks=(other ? [point,other] : [point]).map(p=>centre(p,h));
    if (marks.some(([x,y])=>x-5<rect[0] || x+5>=rect[2] || y-5<rect[1] || y+5>=rect[3])) return bad();
    for (const f of frames) {
      const d=f?.data;
      if (f?.width!==width || f.height!==h || !ArrayBuffer.isView(d) ||
          Object.prototype.toString.call(d)!=="[object Uint8ClampedArray]" || d.length!==4*width*h) return bad();
      for (let i=3;i<d.length;i+=4) if (d[i]!==255) return bad();
    }
    const first=frames[0].data, last=frames.at(-1).data;
    const zones=landmarks(first,rect,marks);
    if (zones.length<4) return result(null,"Too few fixed features to verify the same tabletop.");
    const seen=frames.map(f=>registered(first,f.data,zones));
    away=seen.filter(s=>!s).length;
    const start=seen.indexOf(false), end=seen.lastIndexOf(false);
    if (away) {
      if (end<seen.length-1) returned=end+1;
      if (returned===null || returned===seen.length-1 || start<2 || end-start+1!==away)
        return result(null,"The camera lost the board. Choose two stable overhead views around a single cut.");
    }
    const refs=marks.map(m=>patch(first,m));
    if (refs.some(ref=>ref.spread<11)) return result(null,"Mark a more distinctive feature on each squad.");
    const ambiguous=()=>result(null,"A similar patch is unaccounted for. Mark the other squad or check the unit manually.");
    if (unexpected(refs[0],first,rect,marks)) return ambiguous();
    const holds=ref=>{
      const fits=frames.map((f,i)=>seen[i] && ref.fits(f.data));
      if (!fits.at(-1) || !fits.at(-2)) return false;
      // Brief hand movement is allowed only if the spot settles again
      // before the camera leaves. Never link a displacement across a cut.
      if (away && !(fits[start-1] && fits[start-2] && fits[returned] && fits[returned+1])) return false;
      return fits.filter(Boolean).length >= (frames.length-away)*.75;
    };
    if (other && !holds(refs[1]))
      return result(null,"The other squad changed or became hidden. Check both numbers and mark by hand.");
    if (holds(refs[0])) {
      if (other && prefersSwap(first,last,marks))
        return result(null,"The two marks may have swapped places. Identify the squad by hand.");
      if (unexpected(refs[0],last,rect,marks)) return ambiguous();
      return result(point.slice(),away ?
        "The same spot is visible after the camera returns. Check for an off-camera swap." :
        "The mark still lines up. Verify the squad number and position.");
    }
    if (away) return result(null,"The mark changed across the cut. Identify the squad again by hand.");
    // Only consider a visible lift when a second, stationary reference
    // rules out the marked lookalike. A sampled cut always stops this path.
    const motion=typeof module!=="undefined" && module.exports ? require("./game_frame_motion.js") : root.WHGameFrameMotion;
    if (other && motion) {
      const move=motion.recover(frames,point,board);
      if (move.point && separated(move.point,other,h) &&
          !unexpected(refs[0],last,rect,[centre(move.point,h),marks[1]]))
        return result(move.point,"Possible placement while the other squad stayed put. Verify both squads.",true);
    }
    return result(null,"The original mark changed. Check the squad and place it manually.");
  }
  const api={check,times,separated};
  if (typeof module!=="undefined" && module.exports) module.exports=api;
  else root.WHGameFrameIdentity=api;
})(typeof globalThis!=="undefined" ? globalThis : this);
