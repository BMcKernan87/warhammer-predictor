/* Optional visual hint for a pair of small, local, same-view images. The
 * caller supplies a marked point in the first image. A matching patch is
 * evidence for review only, never a unit identity or a tabletop position. */
(function (root) {
  "use strict";
  const unknown = reason => ({point:null, reason});
  const inside = n => Number.isFinite(n) && n >= 0 && n <= 1;
  function valid(frame) {
    if (!frame) return false;
    const {width, height, data} = frame;
    return Number.isInteger(width) && width >= 60 && width <= 320 &&
      Number.isInteger(height) && height >= 60 && height <= 480 &&
      ArrayBuffer.isView(data) && Object.prototype.toString.call(data) === "[object Uint8ClampedArray]" &&
      data.length === 4 * width * height;
  }
  function difference(a, i, b, j) {
    return Math.abs(a[i]-b[j]) + Math.abs(a[i+1]-b[j+1]) + Math.abs(a[i+2]-b[j+2]);
  }

  // The patch starts at its centre so a poor candidate can be rejected
  // quickly. Compare the full square including the edges around the mark.
  function template(data, width, x, y, radius) {
    const offsets = [], anchor = 4 * (y*width + x);
    for (let r = 0; r <= radius; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
        if (Math.max(Math.abs(dx),Math.abs(dy)) === r) offsets.push(4 * (dy*width + dx));
    }
    const mean = [0,0,0];
    for (const d of offsets)
      for (let k=0; k<3; k++) mean[k] += data[anchor+d+k] / offsets.length;
    let spread = 0;
    for (const d of offsets)
      for (let k=0; k<3; k++) spread += Math.abs(data[anchor+d+k]-mean[k]);
    return {data, anchor, offsets, spread:spread / (3 * offsets.length)};
  }

  // Mean absolute RGB error in byte values. These conservative tolerances
  // are for the synthetic exercises. They are not confidence probabilities.
  function locate(frame, patch, r) {
    const {data, width, height} = frame, {offsets, anchor, spread} = patch;
    const limit = Math.min(16, spread * 0.35);
    const budget = 3 * offsets.length * (limit + 8);
    const core = (2 * Math.floor(r/2) + 1) ** 2;
    const coreBudget = 3 * core * (limit + 8);
    const scores = new Float32Array(width * height).fill(Infinity);
    let best = Infinity, x, y;
    for (let j=r; j<height-r; j++) {
      candidate: for (let i=r; i<width-r; i++) {
        const index = j*width + i;
        let sum = 0;
        for (let n=0; n<offsets.length; n++) {
          const d = offsets[n];
          sum += difference(data,4*index+d,patch.data,anchor+d);
          if (sum > (n < core ? coreBudget : budget)) continue candidate;
        }
        const score = sum / (3*offsets.length);
        scores[index] = score;
        if (score < best) { best = score; x = i; y = j; }
      }
    }
    if (best > limit) return unknown("No clear visual match. Check for a hidden unit or a changed view.");
    // Adjacent shifts of the same patch compete with each other. A second
    // plausible location outside that small neighbourhood is ambiguous.
    for (let j=r; j<height-r; j++) for (let i=r; i<width-r; i++)
      if (scores[j*width+i] <= best+8 && Math.max(Math.abs(i-x),Math.abs(j-y)) > r/2)
        return unknown("Similar areas make the match ambiguous. Identify the unit yourself.");
    return {x,y};
  }

  function match(previous, current, point) {
    if (!valid(previous) || !valid(current) || !Array.isArray(point) || point.length !== 2 ||
        !inside(point[0]) || !inside(point[1])) return unknown("Choose two clear frames and mark a visible unit.");
    const {width, height, data} = previous;
    if (current.width !== width || current.height !== height)
      return unknown("The frame dimensions changed. Check the camera view.");
    const radius = Math.max(5,Math.min(9,Math.round(Math.min(width,height)/20)));
    const x = Math.floor(point[0]*width), y = Math.floor(point[1]*height);
    if (x < radius || width-x <= radius || y < radius || height-y <= radius)
      return unknown("The mark is too close to the frame edge to compare.");
    // Widespread change can be a cut, pan, zoom, lighting shift or obstruction.
    // A stable background alone is never sufficient to identify a subject.
    let changed = 0;
    for (let i=0; i<data.length; i+=4) {
      if (data[i+3] !== 255 || current.data[i+3] !== 255)
        return unknown("A frame contains transparent pixels. Choose a complete view.");
      if (difference(data,i,current.data,i) > 54) changed++;
    }
    if (changed > width * height * 0.08)
      return unknown("Too much of the view changed. Check for a cut or camera movement.");
    const patch = template(data,width,x,y,radius);
    if (patch.spread < 12) return unknown("Too little contrast. Mark a more distinctive feature on the unit.");
    const source = locate(previous,patch,radius);
    if (source.reason) return source;
    const found = locate(current,patch,radius);
    if (found.reason) return found;
    return {point:[point[0] + (found.x-x)/width, point[1] + (found.y-y)/height],
      reason:"A similar patch is visible. Check the unit and its position."};
  }

  const api = {match};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameFrameMatch = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
