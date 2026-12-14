/* Independent, invented labels. No footage, identities or profile data.
 * Changing matcher thresholds cannot change the truth rectangles. */
"use strict";
const width = 240, height = 136;
const point = (x,y) => [x/width,y/height];
const box = (x,y) => [...point(x-7,y-7), ...point(x+7,y+7)];

function board(game, kind, before, x, y) {
  const data = Buffer.alloc(width * height * 4);
  const camera = !before && kind === "camera";
  const cut = !before && kind === "cut";
  const ink = game === "40k" ? [19,235,137] : [220,82,179];
  function paint(x,y,rgb) {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = 4 * (camera ? (height-1-y)*width + width-1-x : y*width+x);
    data.set(rgb,i);
    data[i+3] = 255;
  }
  for (let j=0;j<height;j++) for (let i=0;i<width;i++) {
    const noise = (i*67 + j*59 + i*j) % 13;
    const light = i < 60 || j < 45 || (i > 112 && j > 94);
    const shade = (light ? 115 : 60) + noise + (before ? 0 : 3);
    paint(i,j,cut ? [185,shade,155] : [shade-10,shade,shade+18]);
  }
  function token(px,py) {
    for (let u=-7;u<=7;u++) for (let v=-7;v<=7;v++) {
      if (u*u+v*v <= 49) paint(px+u,py+v,u===-2 || v===1 ? [5,12,16] : ink);
    }
    for (let u=0;u<4;u++) for (let v=-5;v<-1;v++) paint(px+u,py+v,[253,244,249]);
  }
  token(x,y);
  if (!before && kind === "occlusion")
    for (let u=84;u<=149;u++) for (let v=40;v<=115;v++) paint(u,v,[15,21,20]);
  if (!before && kind === "duplicate") token(185,y);
  return {width,height,rgba:data.toString("base64")};
}

module.exports = function pairs() {
  const cases = [];
  for (const game of ["40k","aos"]) {
    const reverse = game === "aos";
    const left = reverse ? "right" : "left";
    const right = reverse ? "left" : "right";
    for (const [challenge,x,y,region] of [
      ["move",115,28,"centre"], ["contrast",115,79,"centre"], ["hold",38,63,left],
      ["camera",38,63,left], ["occlusion",115,79,null], ["duplicate",115,28,null],
      ["cut",115,79,null], ["return",188,54,right], ["incomplete",1,65,null],
      ["unoriented",115,28,null],
      // The original leaves the shot. Only an identical squad is visible
      // elsewhere, so the pair itself cannot establish continuity.
      ["substitute",188,108,null]
    ]) {
      const turn = challenge === "camera"; // View changes by half a turn.
      const orientation = ["incomplete","unoriented"].includes(challenge) ? null :
        reverse !== turn ? "reversed" : "normal";
      cases.push({
        id:game+"-"+challenge, game, challenge, orientation,
        previous:board(game,challenge,true,38,63), point:point(38,63),
        current:board(game,challenge,false,x,y),
        expected:region ? {region,box:turn ? box(width-1-x,height-1-y) : box(x,y)} : null
      });
    }
  }
  return {format:"pip-frame-pairs",version:1,cases};
};
