/* Optional local review of one fixed tabletop. Find intervals worth
 * inspecting, never a unit ID, event, score or inferred game action. */
(function(root){
  "use strict";
  const motion = typeof module !== "undefined" && module.exports ?
    require("./game_frame_motion.js") : root.WHGameFrameMotion;
  const width=240, maxSeconds=600, queueLimit=600;
  function requireInput(ok,message) {
    if (!ok) throw Object.assign(new Error(message),{name:"ScanError"});
  }
  function checkCancelled(signal) {
    if (signal?.aborted) throw Object.assign(new Error("Scan cancelled."),{name:"AbortError"});
  }
  function validFrame(frame,height) {
    const d=frame?.data;
    if (frame?.width!==width || frame.height!==height || !ArrayBuffer.isView(d) ||
        Object.prototype.toString.call(d)!=="[object Uint8ClampedArray]" || d.length!==width*height*4) return false;
    for (let i=3;i<d.length;i+=4) if (d[i]!==255) return false;
    return true;
  }
  const delta = (a,b,i,j=i) => (Math.abs(a[i]-b[j])+Math.abs(a[i+1]-b[j+1])+Math.abs(a[i+2]-b[j+2]))/3;
  // Use fixed edges spread across the selected tabletop. Broadcast panels
  // outside that rectangle must never establish continuity across a cut.
  function sameView(first,[l,t,r,b]) {
    const zones=Array.from({length:12},()=>[]);
    for (let y=t;y<b-1;y++) for (let x=l;x<r-1;x++) {
      const i=4*(y*width+x);
      if (Math.max(delta(first,first,i,i+4),delta(first,first,i,i+4*width))>=15)
        zones[Math.floor(4*(x-l)/(r-l))+4*Math.floor(3*(y-t)/(b-t))].push(i);
    }
    const landmarks=zones.filter(z=>z.length>=12);
    requireInput(landmarks.length>=4,"Choose a clear overhead view with visible tabletop features.");
    return data => {
      let stable=0;
      for (const zone of landmarks) {
        let shared=0;
        for (const i of zone) if (delta(first,data,i)<=24) shared++;
        if (shared>=zone.length*.6) stable++;
      }
      return stable>=Math.max(4,landmarks.length*.6);
    };
  }
  // For each pair of endpoints, isolate small settled changes. A moving
  // hand can cover much more of the board than a model or group of bases.
  function origins(frames,[l,t,r,b],mask) {
    const first=frames[0].data, last=frames.at(-1).data, prior=frames.at(-2).data;
    const changed=[];
    for (let y=t;y<b;y++) for(let x=l;x<r;x++) {
      const p=y*width+x,i=4*p;
      if (delta(first,last,i)>35 && delta(last,prior,i)<18) {
        mask[p]=1;
        changed.push(p);
      }
    }
    const marks=[];
    for (const p of changed) {
      if (!mask[p]) continue;
      const part=[p];
      mask[p]=0;
      let sx=0,sy=0;
      for (let n=0;n<part.length;n++) {
        const x=part[n]%width,y=Math.floor(part[n]/width);
        sx+=x; sy+=y;
        for (let j=-1;j<=1;j++) for(let k=-1;k<=1;k++) {
          const q=part[n]+j*width+k;
          if (x+k>=l && x+k<r && mask[q]) {mask[q]=0;part.push(q);}
        }
      }
      if (part.length<9 || part.length>220) continue;
      const x=Math.round(sx/part.length),y=Math.round(sy/part.length);
      if (x<l+2 || x>=r-2 || y<t+2 || y>=b-2) continue;
      const i=4*(y*width+x);
      if (delta(first,last,i)<30) continue;
      marks.push({x,y,size:part.length});
    }
    return marks;
  }

  // Decide which way a change went. The vacated spot should look more
  // like the surrounding tabletop than the original patch. Apply the
  // reverse at arrival. This also rules out linking the empty space
  // before one placement to another empty space after a later pickup.
  function standsOut(occupied,empty,neighbour,x,y,[l,t,r,b]) {
    const ink=[0,0,0],ground=[0,0,0];
    let changed=0;
    // A fingertip can be still while the surrounding hand keeps moving.
    // Require a settled neighbourhood, not just a similar centre pixel.
    let area=0,large=0,patch=0;
    for(let j=Math.max(t-y,-8);j<=Math.min(b-1-y,8);j++)
      for(let i=Math.max(l-x,-8);i<=Math.min(r-1-x,8);i++) {
        const p=4*((y+j)*width+x+i);
        if (Math.abs(i)<=5 && Math.abs(j)<=5) {
          changed+=delta(occupied,neighbour,p);
          patch++;
        }
        if (delta(occupied,empty,p)>=25) large++;
        area++;
      }
    if (changed>15*patch || large*2>=area) return false;
    changed=0;
    for(let j=-2;j<=2;j++) for(let i=-2;i<=2;i++) {
      const p=4*((y+j)*width+x+i);
      changed+=delta(occupied,neighbour,p);
      for (let k=0;k<3;k++) {
        ink[k]+=occupied[p+k]/25;
        ground[k]+=empty[p+k]/25;
      }
    }
    if (changed>18*25 || delta(ink,ground,0)<35) return false;
    let contrast=0,background=0,count=0;
    for(let j=Math.max(t-y,-9);j<=Math.min(b-1-y,9);j++)
      for(let i=Math.max(l-x,-9);i<=Math.min(r-1-x,9);i++) {
        const d=i*i+j*j;
        if (d<36 || d>81) continue;
        const p=4*((y+j)*width+x+i);
        contrast+=delta(occupied,ink,p,0);
        background+=delta(empty,ground,p,0);
        count++;
      }
    return count>0 && contrast>=35*count && contrast-background>=16*count;
  }
  const distance=(a,b,h)=>Math.hypot(width*(a[0]-b[0]),h*(a[1]-b[1]));
  function detect(frames,board,rect,mask) {
    const height=frames[0].height, end=frames.at(-1).seconds;
    const last=frames.at(-1).data, prior=frames.at(-2).data;
    // At least one endpoint needs a complete ring of surroundings.
    // Two clipped edges can easily link hands entering the picture.
    const interior=(x,y)=>x>=rect[0]+9 && x<rect[2]-9 && y>=rect[1]+9 && y<rect[3]-9;
    const choices=[];
    for (let i=frames.length-5;i>=0;i--) {
      const window=frames.slice(i);
      const marks=origins(window,rect,mask);
      if (marks.length<2 || marks.length>16) continue;
      const first=window[0].data;
      for (const {x,y,size} of marks) {
        if (!standsOut(first,last,frames[i-1]?.data || window[1].data,x,y,rect)) continue;
        const from=[(x+.5)/width,(y+.5)/height];
        const {point:to}=motion.recover(window,from,board);
        if (!to) continue;
        const tx=Math.floor(to[0]*width),ty=Math.floor(to[1]*height);
        if (!interior(x,y) && !interior(tx,ty)) continue;
        const dest=marks.find(m=>Math.hypot(m.x-tx,m.y-ty)<5);
        if (!dest || tx<rect[0]+2 || tx>=rect[2]-2 || ty<rect[1]+2 || ty>=rect[3]-2 ||
            !standsOut(last,first,prior,tx,ty,rect)) continue;
        choices.push({start:window[0].seconds,end,from,to,weight:Math.min(size,dest.size)});
      }
    }
    return choices;
  }
  async function scan({reader,reference,board=[0,0,1,1],start,end,limit=null,cuts=[],signal,onProgress}={}) {
    checkCancelled(signal);
    requireInput(reader?.kind==="video" && typeof reader.read==="function" && Number.isFinite(reader.duration),
      "Choose a local video with a known duration.");
    const allowed=s=>Number.isFinite(s) && s>=0 && s<reader.duration &&
      (limit===null || (Number.isFinite(limit) && s<=limit));
    requireInput(allowed(start) && allowed(end) && allowed(reference?.seconds) &&
      end-start>=4-1e-9 && end-start<=maxSeconds+1e-9,"Choose 4–600 seconds of video available at this step.");
    const h=reference.height;
    requireInput(Number.isInteger(h) && h>=60 && h<=480 && validFrame(reference,h),
      "Choose a complete overhead reference frame.");
    requireInput(Array.isArray(board) && board.length===4 && board.every(v=>Number.isFinite(v) && v>=0 && v<=1) &&
      board[2]-board[0]>=.1-Number.EPSILON && board[3]-board[1]>=.1-Number.EPSILON,"Check the board edges.");
    const bounds=board.slice();
    const rect=[Math.ceil(bounds[0]*width),Math.ceil(bounds[1]*h),Math.floor(bounds[2]*width),Math.floor(bounds[3]*h)];
    const registered=sameView(reference.data,rect);
    const frames=[],mask=new Uint8Array(width*h), suggestions=[];
    const samples=Math.floor(end-start+1e-9)+1;
    let skipped=0;
    for(let i=0;i<samples;i++) {
      checkCancelled(signal);
      const seconds=Math.min(end,start+i);
      // Footage on either side of a removed part is two separate views: never link a move across it (#126).
      if (i && cuts.some(c=>c>start+i-1 && c<=seconds)) frames.length=0;
      let frame;
      try { frame=await reader.read(seconds); }
      catch {checkCancelled(signal);requireInput(false,"Could not read the interval. Try a shorter range or another clip.");}
      checkCancelled(signal);
      if (frame?.seconds!==seconds || !validFrame(frame,h) || !registered(frame.data)) {
        frames.length=0;
        skipped++;
      } else {
        // Retain only a rolling window of reduced pixels, never the canvas.
        frames.push({width,height:h,seconds,data:frame.data});
        if (frames.length>16) frames.shift();
        if (frames.length>=5) {
          for (const c of detect(frames,bounds,rect,mask)) {
            const previous=suggestions.find(s=>s.end>=c.start && distance(s.from,c.from,h)<12 && distance(s.to,c.to,h)<12);
            if (!previous) suggestions.push(c);
            else if (previous.weight<c.weight) Object.assign(previous,c);
          }
        }
      }
      onProgress?.({done:i+1,total:samples});
    }
    checkCancelled(signal);
    const candidates=suggestions.sort((a,b)=>a.start-b.start || a.end-b.end).slice(0,queueLimit)
      .map(({start,end,from,to})=>({start,end,from,to}));
    return {candidates,samples,skipped,truncated:suggestions.length>queueLimit};
  }
  const api={scan};
  if(typeof module!=="undefined" && module.exports) module.exports=api;
  else root.WHGameFrameScan=api;
})(typeof globalThis!=="undefined" ? globalThis : this);
