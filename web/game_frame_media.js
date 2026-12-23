/* Decode only a user-selected local still or paused video frame. No uploaded
 * files, frame scans or URLs from a record. The digest identifies the browser
 * preview pixels. Different decoders can render the same source differently. */
(function (root) {
  "use strict";
  const MiB = 1024 * 1024;
  const formats = "Choose a PNG or JPEG still, or an MP4 or WebM clip.";
  const decodeError = "This browser could not read that frame. Try a PNG or JPEG screenshot.";
  const closedError = "Frame selection closed.";
  class FrameError extends Error {}
  function check(ok, message = formats) { if (!ok) throw new FrameError(message); }
  function dimensions(w,h) {
    check(w >= 96 && h >= 54 && w <= 8192 && h <= 8192 && w*h <= 24000000 && w/h >= 0.5 && w/h <= 4,
      "Choose a clear board view between 96 × 54 and 24 megapixels, with an aspect ratio from 1:2 to 4:1.");
  }

  // File names and MIME labels alone cannot identify a still. Check image
  // dimensions before decoding and keep active formats out of the preview.
  function identify(bytes) {
    const d = new DataView(bytes), b = new Uint8Array(bytes), n = b.length;
    check(n >= 16);
    const ascii = (i,len) => String.fromCharCode(...b.subarray(i,i+len));
    if (d.getUint32(0) === 0x89504e47 && d.getUint32(4) === 0x0d0a1a0a) {
      check(n >= 33 && d.getUint32(8) === 13 && ascii(12,4) === "IHDR");
      dimensions(d.getUint32(16),d.getUint32(20));
      for (let i = 33; i+8 <= n; i += 12+d.getUint32(i)) {
        const tag = ascii(i+4,4);
        check(tag !== "acTL", "Use a single still from the animation.");
        if (tag === "IDAT") return "image/png";
      }
    } else if (d.getUint16(0) === 0xffd8) {
      for (let i = 2; i+9 <= n && b[i] === 0xff;) {
        while (b[i] === 0xff) i++;
        const marker = b[i++];
        check(i+7 <= n && d.getUint16(i) >= 2);
        if (marker >= 0xc0 && marker <= 0xc2) {
          dimensions(d.getUint16(i+5),d.getUint16(i+3));
          return "image/jpeg";
        }
        i += d.getUint16(i);
      }
    } else if (ascii(4,4) === "ftyp" && /^(isom|iso[2-9]|mp4[12]|avc1|M4V )$/.test(ascii(8,4))) {
      return "video/mp4";
    } else if (d.getUint32(0) === 0x1a45dfa3 && ascii(4,128).includes("webm")) {
      return "video/webm";
    }
    throw new FrameError(formats);
  }

  function draw(source, width, height) {
    const canvas = root.document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d");
    check(ctx,decodeError);
    ctx.drawImage(source,0,0,width,height);
    return {canvas,data:ctx.getImageData(0,0,width,height).data};
  }
  async function capture(source, w, h, seconds) {
    dimensions(w,h);
    const scale = Math.min(1,960/w,960/h);
    const preview = draw(source,Math.round(w*scale),Math.round(h*scale));
    const width = 240, height = Math.round(h*width/w);
    const {data} = draw(preview.canvas,width,height);
    const digest = await root.crypto.subtle.digest("SHA-256",preview.data);
    const hash = Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2,"0")).join("");
    return {canvas:preview.canvas,width,height,data,hash,seconds};
  }

  async function open(file, {signal} = {}) {
    check(file instanceof Blob && file.size > 0);
    check(file.size <= 512*MiB, "Choose a clip up to 512 MiB or a smaller still.");
    const imports = typeof module !== "undefined" && module.exports ? require("./game_import.js") : root.WHGameImport;
    for (const id of imports?.HELD_OUT || [])
      check(!file.name?.includes(id), "This game is kept private for the blind evaluation.");
    check(!signal?.aborted,closedError);
    check(root.crypto?.subtle, "Use a secure browser context to identify a frame.");
    let media, url, video, duration, clipId, closed = false, cancel;
    function clearListeners() {
      if (media) media.onerror = media.onseeked = media.onload = media.onloadedmetadata = null;
    }
    function destroy() {
      if (closed) return;
      closed = true;
      signal?.removeEventListener("abort",destroy);
      cancel?.(closedError);
      clearListeners();
      media?.removeAttribute("src");
      if (media && video) media.load();
      media = null;
      if (url) URL.revokeObjectURL(url);
    }
    signal?.addEventListener("abort",destroy,{once:true});

    // Bound each pending operation, including file reads from unavailable
    // media. Never return a stale bitmap after closing or changing replays.
    async function run(work) {
      check(!closed,closedError);
      check(!cancel,"Wait for the selected frame to load.");
      let timer;
      const abort = new Promise((_, reject) => {
        cancel = reason => reject(new FrameError(reason));
        timer = setTimeout(() => {
          cancel("That frame took too long to load. Try a screenshot.");
          destroy();
        },15000);
      });
      try {
        return await Promise.race([abort,work()]);
      } catch (err) {
        // Native exceptions can contain local paths or the blob URL.
        throw err instanceof FrameError ? err : new FrameError(decodeError);
      } finally {
        clearTimeout(timer);
        cancel = null;
        clearListeners();
      }
    }
    function wait(event, start) {
      return new Promise((resolve,reject) => {
        media["on"+event] = () => resolve();
        media.onerror = () => reject(new FrameError(decodeError));
        start();
      });
    }
    try {
      await run(async () => {
        const bytes = await file.slice(0,MiB).arrayBuffer();
        check(!closed,closedError);
        const type = identify(bytes);
        check(!file.type || file.type === type);
        video = type.startsWith("video/");
        check(video || file.size <= 16*MiB, "Choose a still up to 16 MiB.");
        media = root.document.createElement(video ? "video" : "img");
        if (video) { media.preload = "metadata"; media.muted = true; media.playsInline = true; }
        url = URL.createObjectURL(file.slice(0,file.size,type));
        await wait(video ? "loadedmetadata" : "load", () => { media.src = url; });
        duration = video ? media.duration : null;
        if (video) {
          check(Number.isFinite(duration) && duration > 0, "Use a clip with a known duration or choose a screenshot.");
          dimensions(media.videoWidth,media.videoHeight);
          // Recognise the same clip after a reload without keeping its name or any of it (#128).
          // Without it the review can't be resumed later, which is no reason to refuse the clip.
          try {
          const ends = new Uint8Array([...new Uint8Array(bytes.slice(0,65536)),
            ...new Uint8Array(await file.slice(Math.max(0,file.size-65536)).arrayBuffer()),
            ...new root.TextEncoder().encode(file.size + "|" + duration)]);
          clipId = Array.from(new Uint8Array(await root.crypto.subtle.digest("SHA-256",ends)), x => x.toString(16).padStart(2,"0")).join("");
          } catch { clipId = undefined; }
        }
      });
    } catch (err) { destroy(); throw err; }

    function read(seconds) {
      return run(async () => {
        if (!video) return capture(media,media.naturalWidth,media.naturalHeight,null);
        check(Number.isFinite(seconds) && seconds >= 0 && seconds < duration,
          "Choose a time from the start of the clip to just before its end.");
        // Even at zero, wait for the requested seek. Never substitute the
        // poster or the last frame. The time is a media offset, not a frame ID.
        await wait("seeked", () => { media.currentTime = seconds; });
        // Some low-rate WebM decoders stay at EOF on the first backward
        // seek after a scan. Reload the same local blob once, then verify
        // the requested time as usual. Keep the original abort and timeout.
        if (media && media.currentTime===duration && seconds<duration) {
          await wait("loadedmetadata", () => { media.src = url; });
          check(media && media.duration===duration,decodeError);
          await wait("seeked", () => { media.currentTime = seconds; });
        }
        // A seek may finish before the decoder has painted any pixels.
        // Retry the same offset once. A blank frame must not seed a scan.
        for (let attempt=0;attempt<2;attempt++) {
          check(media && !media.seeking && media.readyState >= 2 && Math.abs(media.currentTime-seconds) <= 0.001,
            "The selected time could not be verified. Choose a screenshot.");
          const frame=await capture(media,media.videoWidth,media.videoHeight,seconds);
          if (frame.data[3] || frame.data.some((v,i)=>i%4===3 && v)) return frame;
          if (!attempt && media) await wait("seeked", () => { media.currentTime = seconds; });
        }
        throw new FrameError(decodeError);
      });
    }
    return {kind:video ? "video" : "image",duration,read,destroy,...(clipId ? {clipId} : {})};
  }
  const api = {open};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameFrameMedia = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
