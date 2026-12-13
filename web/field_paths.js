/* Inch coordinates, solid rectangular obstacles, point groups. A route may
 * graze an outside edge. Joined walls, corner pinches and the seam between a
 * wall and the table edge are sealed. Optional clearance pads each wall on
 * both axes and insets the board (square footprint). Sight uses no padding. */
(function(root){
  "use strict";
  const eps=1e-9;
  const finite=Number.isFinite;
  const point=p=>Array.isArray(p)&&p.length===2&&finite(p[0])&&finite(p[1]);
  const length=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const copy=p=>p.slice();
  function geometry(width,height,terrain,pad){
    const right=width-pad,bottom=height-pad;
    const walls=terrain.map(({x,y,w,h})=>({
      // Extend flush faces beyond the table so a boundary-hugging segment
      // still crosses solid interior. No clipped corner can become a shortcut.
      l:x-pad<=pad+eps?-width:x-pad, r:x+w+pad>=right-eps?2*width:x+w+pad,
      t:y-pad<=pad+eps?-height:y-pad, b:y+h+pad>=bottom-eps?2*height:y+h+pad
    }));
    const solids=walls.slice(),pinches=[];
    // Open interiors alone would admit a route right down a shared seam.
    // Bridge a common face with a rectangle contained in the union. Block a
    // single diagonal contact explicitly, even as an intermediate waypoint.
    for(const a of walls)for(const b of walls){
      if(a===b)continue;
      if(Math.abs(a.r-b.l)<=eps){
        const start=Math.max(a.t,b.t),end=Math.min(a.b,b.b);
        if(end>start+eps)solids.push({l:a.l,r:b.r,t:start,b:end});
        else if(Math.abs(end-start)<=eps)pinches.push([a.r,start]);
      }
      if(Math.abs(a.b-b.t)<=eps){
        const l=Math.max(a.l,b.l),r=Math.min(a.r,b.r);
        if(r>l+eps)solids.push({l,r,t:a.t,b:b.b});
      }
    }
    function valid(p){
      if(!point(p))return false;
      const [x,y]=p;
      return x>=pad&&x<=right&&y>=pad&&y<=bottom&&
        !solids.some(w=>x>w.l+eps&&x<w.r-eps&&y>w.t+eps&&y<w.b-eps)&&
        !pinches.some(q=>length(p,q)<=eps);
    }
    function clear(a,b){
      // Separating axes for a segment and an axis-aligned rectangle. If
      // bounding boxes overlap, test the two extreme corners against the
      // normal of the segment. Touching without entering is allowed.
      const dx=b[0]-a[0],dy=b[1]-a[1],tol=eps*(Math.abs(dx)+Math.abs(dy));
      const x0=Math.min(a[0],b[0]),x1=Math.max(a[0],b[0]);
      const y0=Math.min(a[1],b[1]),y1=Math.max(a[1],b[1]);
      const cross=(x,y)=>dx*(y-a[1])-dy*(x-a[0]);
      for(const w of solids){
        if(x1<=w.l+eps||x0>=w.r-eps||y1<=w.t+eps||y0>=w.b-eps)continue;
        if(cross(dy>0?w.l:w.r,dx>0?w.b:w.t)>tol&&
           cross(dy>0?w.r:w.l,dx>0?w.t:w.b)<-tol)return false;
      }
      return !pinches.some(([x,y])=>x>=x0-eps&&x<=x1+eps&&y>=y0-eps&&y<=y1+eps&&Math.abs(cross(x,y))<=tol);
    }
    const corners=walls.flatMap(({l,t,r,b})=>[[l,t],[r,t],[l,b],[r,b]]).filter(valid);
    return {valid,clear,corners:[...new Map(corners.map(p=>[String(p),p])).values()]};
  }
  function prepare({width,height,terrain=[],clearance=0}={}){
    if(![width,height,clearance].every(finite)||clearance<0||Math.min(width,height)<=2*clearance+eps)
      throw new RangeError("Check table dimensions and clearance.");
    if(!Array.isArray(terrain)||terrain.length>64)throw new RangeError("Supply up to 64 terrain rectangles.");
    for(const w of terrain){
      if(!w||![w.x,w.y,w.w,w.h].every(finite)||w.x<0||w.y<0||w.w<=eps||w.h<=eps||
         w.x+w.w>width+eps||w.y+w.h>height+eps)throw new RangeError("Terrain must fit on the table.");
    }
    const sight=geometry(width,height,terrain,0);
    const {valid,clear,corners}=clearance?geometry(width,height,terrain,clearance):sight;
    const visible=(a,b)=>sight.valid(a)&&sight.valid(b)&&sight.clear(a,b);
    // A shortest polygonal route bends only at exposed obstacle corners.
    // Build the visibility graph once and reuse the tree to each objective.
    const n=corners.length,edges=corners.map(()=>[]),trees=new Map();
    for(let i=0;i<n;i++)for(let j=0;j<i;j++){
      if(!clear(corners[i],corners[j]))continue;
      const d=length(corners[i],corners[j]);
      edges[i].push([j,d]);
      edges[j].push([i,d]);
    }
    function tree(to){
      const key=String(to);
      if(trees.has(key))return trees.get(key);
      const cost=corners.map(q=>clear(q,to)?length(q,to):Infinity);
      const next=Array(n).fill(-1),done=new Set();
      while(done.size<n){
        let i=-1,best=Infinity;
        for(let j=0;j<n;j++)if(!done.has(j)&&cost[j]<best){best=cost[j];i=j;}
        if(i<0)break;
        done.add(i);
        for(const [j,d] of edges[i])if(best+d<cost[j]-eps){
          cost[j]=best+d;
          next[j]=i;
        }
      }
      if(trees.size>=128)trees.delete(trees.keys().next().value);
      const result={cost,next};
      trees.set(key,result);
      return result;
    }
    function route(from,to){
      if(!valid(from)||!valid(to))return null;
      if(clear(from,to))return {points:[copy(from),copy(to)],distance:length(from,to)};
      const {cost,next}=tree(to);
      let via=-1,distance=Infinity;
      for(let i=0;i<n;i++){
        const d=length(from,corners[i])+cost[i];
        if(d<distance-eps&&clear(from,corners[i])){distance=d;via=i;}
      }
      if(via<0)return null;
      const points=[copy(from)];
      for(let i=via;i>=0;i=next[i]){
        if(length(points[points.length-1],corners[i])>0)points.push(copy(corners[i]));
      }
      if(length(points[points.length-1],to)>0)points.push(copy(to));
      return {points,distance};
    }
    return {valid,visible,route};
  }
  function advance(path,budget){
    if(!path||!Array.isArray(path.points)||!path.points.length||!path.points.every(point)||!finite(budget)||budget<0)
      throw new RangeError("Supply a reachable route and a nonnegative movement allowance.");
    const points=path.points;
    if(!budget)return copy(points[0]);
    if(budget>=path.distance)return copy(points[points.length-1]);
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],d=length(a,b);
      if(budget<d)return a.map((x,k)=>x+(b[k]-x)*budget/d);
      budget-=d;
    }
    return copy(points[points.length-1]);
  }
  const api={prepare,advance};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHFieldPaths=api;
})(typeof globalThis!=="undefined"?globalThis:this);
