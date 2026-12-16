/* Synthetic headers and event doubles. Browser codecs are checked separately. */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const crypto = require("node:crypto"), fs = require("node:fs"), vm = require("node:vm");
const {open} = require("../../web/game_frame_media.js");
const code = fs.readFileSync(require.resolve("../../web/game_frame_media.js"),"utf8");

function png(w = 1200, h = 800, tag = "IDAT") {
  const bytes = Buffer.alloc(41);
  bytes.write("89504e470d0a1a0a0000000d49484452",0,"hex");
  bytes.writeUInt32BE(w,16); bytes.writeUInt32BE(h,20); bytes.write(tag,37);
  return new File([bytes],"personal.png",{type:"image/png"});
}
const mp4 = new File(["0000ftypisom0000"],"personal.mp4",{type:"video/mp4"});

test("Reject URLs, active formats, renamed media, unsupported dimensions and held-out sources before decoding", async () => {
  for (const file of ["https://example.invalid/clip",new Blob(),new Blob(["<svg onload='x()'></svg>"],{type:"image/png"}),
    new File([mp4],"not.png",{type:"image/png"}),png(8193,3000),png(7000,4000),png(60,40),png(360,800),
    png(1200,500,"acTL"),new Blob([Buffer.from("ffd8ffe00000ff".repeat(8),"hex")])]) {
    await assert.rejects(open(file),/Choose|Use a single still/);
  }
  await assert.rejects(open(new File([mp4],"9FysrCdSrv0.mp4")),/blind evaluation/);
  class Large extends Blob { get size() { return 513*1024*1024; } }
  await assert.rejects(open(new Large()),/512 MiB/);
  class Unavailable extends File { slice() { throw new Error(this.name); } }
  await assert.rejects(open(new Unavailable(["x"],"private file")),/could not read that frame/);
});

function harness() {
  const active = new Set();
  const media = {
    videoWidth:480, videoHeight:270, naturalWidth:1200, naturalHeight:800,
    duration:6, readyState:2, load() {}, removeAttribute() {},
    set src(url) {
      assert.ok(active.has(url));
      queueMicrotask(() => (this.onloadedmetadata || this.onload)?.());
    },
    get currentTime() { return this.time; },
    set currentTime(t) {
      this.time = t;
      queueMicrotask(() => this.onseeked?.());
    }
  };
  const document = {
    createElement(tag) {
      if (tag !== "canvas") return media;
      return {getContext:() => ({
        drawImage() {},
        getImageData:(x,y,w,h) => {
          const data=new Uint8ClampedArray(4*w*h);
          if (w===240 && !(media.blankReads>0)) data[3]=255;
          else if (w===240) media.blankReads--;
          return {data};
        }
      })};
    }
  };
  const URL = {createObjectURL:blob => { active.add(blob); return blob; }, revokeObjectURL:blob => active.delete(blob)};
  const root = {URL,document,Blob,crypto:crypto.webcrypto,setTimeout,clearTimeout};
  vm.runInNewContext(code,root);
  return {open:root.WHGameFrameMedia.open,media,active,root};
}

test("The still has bounded preview and matching pixels, and a digest of the preview only", async () => {
  const {open,active} = harness(), source = await open(png());
  assert.equal(source.kind,"image");
  assert.equal(source.duration,null);
  const {canvas,width,height,data,seconds,hash} = await source.read();
  assert.deepEqual([canvas.width,canvas.height,width,height,seconds],[960,640,240,160,null]);
  assert.equal(data.length,240*160*4);
  assert.equal(hash,crypto.createHash("sha256").update(Buffer.alloc(960*640*4)).digest("hex"));
  source.destroy();
  assert.equal(active.size,0);
});

test("Require a finite, explicit video offset and discard interrupted or unavailable frames", async () => {
  const {open,active,media} = harness(), source = await open(mp4);
  assert.equal(source.kind,"video");
  assert.equal(source.duration,6);
  for (const t of [undefined,null,"1",NaN,-0.01,6,Infinity]) await assert.rejects(source.read(t),/Choose a time/);
  const frame = source.read(3.5);
  await assert.rejects(source.read(1),/Wait/);
  const result = await frame;
  assert.deepEqual([result.width,result.height,result.seconds],[240,135,3.5]);
  media.readyState = 1;
  await assert.rejects(source.read(1),/could not be verified/);
  media.readyState = 2;
  assert.equal((await source.read(0)).seconds,0);
  const pending = source.read(2);
  source.destroy(); source.destroy();
  await assert.rejects(pending,/closed/);
  await assert.rejects(source.read(0),/closed/);
  assert.equal(active.size,0);
});

test("Retry an unpainted frame only at the same offset, then fail closed", async () => {
  const {open,media} = harness(), source=await open(mp4);
  media.blankReads=1;
  assert.equal((await source.read(2.5)).seconds,2.5);
  assert.equal(media.currentTime,2.5);
  media.blankReads=3;
  await assert.rejects(source.read(0),/could not read/);
  assert.equal(media.blankReads,1);
  assert.equal(media.currentTime,0);
  source.destroy();
});

test("Recover a local video stuck at EOF once and refuse a second unverified seek", async () => {
  const {open,active,media} = harness(), source = await open(mp4);
  let calls=0;
  Object.defineProperty(media,"currentTime",{
    get(){return this.time;},
    set(t){
      calls++;
      this.time=calls===2 ? t : this.duration;
      queueMicrotask(()=>this.onseeked?.());
    }
  });
  assert.equal((await source.read(2)).seconds,2);
  assert.equal(calls,2);
  await assert.rejects(source.read(1),/could not be verified/);
  assert.equal(calls,4);
  assert.equal(active.size,1);
  source.destroy();
  assert.equal(active.size,0);
});

test("Metadata failure, abort and timeout release local media", async () => {
  const {open,active,media,root} = harness();
  media.duration = Infinity;
  await assert.rejects(open(mp4),/known duration/);
  assert.equal(active.size,0);
  media.duration = 3;
  const controller = new AbortController(), source = await open(mp4,{signal:controller.signal});
  controller.abort();
  await assert.rejects(source.read(0),/closed/);
  await assert.rejects(open(mp4,{signal:controller.signal}),/closed/);
  assert.equal(active.size,0);
  const clip = await open(mp4);
  root.setTimeout = fn => queueMicrotask(fn);
  await assert.rejects(clip.read(0),/too long/);
  assert.equal(active.size,0);
});
