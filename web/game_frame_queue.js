/* One local video and one fixed overhead reference. No game records or
 * unit IDs enter this component. Only the chosen time leaves it in Study. */
(function (root) {
  "use strict";
  // A seek already handed to a video element finishes even after abort.
  // Share one gate across remounts of the same retained player.
  const pending = new WeakMap();
  const whenIdle = reader => pending.get(reader);
  const timestamp = seconds => {
    const ms = Math.round(seconds*1000);
    const pad = n => String(n).padStart(2,"0");
    const fraction = ms%1000 ? "."+String(ms%1000).padStart(3,"0").replace(/0+$/,"") : "";
    return pad(Math.floor(ms/60000))+":"+pad(Math.floor(ms/1000)%60)+fraction;
  };

  /* An unfinished review is kept so a closed tab doesn't lose it (#128): times, ring positions and what was dismissed.
   * Never a picture, a file name or a unit. The clip is known by a digest of its own bytes. */
  const KEY = "wh-frame-queue-v1", PAGE = 10;
  const disk = () => { try { return root.localStorage; } catch { return null; } };
  const pair = p => p && Number.isFinite(p.start) && Number.isFinite(p.end) && p.start<p.end &&
    [p.from,p.to].every(v => Array.isArray(v) && v.length===2 && v.every(n => Number.isFinite(n) && n>=0 && n<=1));
  function saved() {
    try {
      const v = JSON.parse(disk()?.getItem(KEY) || "{}");
      return Object.fromEntries(Object.entries(v && typeof v==="object" ? v : {}).filter(([,r]) => r && Array.isArray(r.items) &&
        r.items.length && r.items.every(p => pair(p) && Number.isInteger(p.n)) && Number.isInteger(r.total)));
    } catch { return {}; }
  }
  function store(clip,row) {
    if (!clip) return;
    try {
      const all = saved();
      delete all[clip];
      if (row) all[clip] = {...row,at:Date.now()};
      const keep = Object.entries(all).sort((a,b)=>b[1].at-a[1].at).slice(0,5);
      if (keep.length) disk().setItem(KEY,JSON.stringify(Object.fromEntries(keep)));
      else disk().removeItem(KEY);
    } catch { /* the review still works for this visit */ }
  }

  function mount(host,{reader,reference,board,limit=null,clipStart=0,recording=t=>t+clipStart,cuts=[],active=()=>true,onBusy=()=>{},onChange=()=>{},use}) {
    const doc = host.ownerDocument;
    const details = doc.createElement("details");
    details.dataset.frameScan = "";
    details.innerHTML = `<summary>Scan for movement</summary>
      <p data-scan-guide></p>
      <div class="scan-times">
        <label>From<input data-scan-start type="text" inputmode="decimal"></label>
        <label>Through<input data-scan-end type="text" inputmode="decimal"></label>
      </div>
      <label class="scan-check"><input type="checkbox" data-scan-confirm>
        I checked the full overhead view and the board edges.</label>
      <div class="scan-actions">
        <button type="button" data-scan-run disabled>Scan video</button>
        <button type="button" data-scan-cancel hidden>Cancel</button>
        <button type="button" data-scan-clear hidden>Clear queue</button>
      </div>
      <div data-scan-saved hidden></div>
      <progress data-scan-progress aria-label="Frames checked" hidden></progress>
      <p data-scan-status role="status"></p>
      <div data-scan-results hidden>
        <label>Possible moves<select data-scan-select></select></label>
        <div class="scan-actions">
          <button type="button" data-scan-prev>Previous</button>
          <button type="button" data-scan-next>Next</button>
          <button type="button" data-scan-dismiss>Dismiss</button>
        </div>
        <p data-scan-left></p>
        <div class="scan-actions" data-scan-pages hidden>
          <button type="button" data-scan-page-prev>Previous page</button>
          <button type="button" data-scan-page-next>Next page</button>
        </div>
        <p>Check the rings for different squads, hands or temporary placements. Short moves and camera cuts can be missed.</p>
        <div data-scan-pair hidden></div>
        <div data-scan-use class="scan-actions" hidden>
          <button type="button" data-scan-use-before>Use before frame</button>
          <button type="button" data-scan-use-after>Use after frame</button>
        </div>
      </div>`;
    host.append(details);
    const q = name => details.querySelector("[data-scan-"+name+"]");
    const {seconds,region} = root.WHGameFrameReview;
    const max = Math.min(limit ?? Infinity,(Math.ceil(reader.duration*1000)-1)/1000);
    const range = () => [seconds(q("start").value),seconds(q("end").value)];
    const visible = () => host.contains(details) && details.open && active();
    let task = null, items = [], index = 0, summary = "", total = 0, hidden = [];
    q("start").value = timestamp(Math.max(0,max-600));
    q("end").value = timestamp(max);
    q("guide").textContent = "Reference at " + timestamp(reference.seconds) + ". Scan 4 seconds to 10 minutes locally. Enter seconds or MM:SS up to " +
      timestamp(max) + "." + (recording(max)!==max ? " These are clip times: " + timestamp(max) + " here is " + timestamp(recording(max)) + " in the recording." : "") +
      (cuts.some(c=>c<max) ? " The clip has a part removed at " + cuts.filter(c=>c<max).map(timestamp).join(", ") + ", so each side is scanned on its own." : "") + (use ? " Choose only times known at this step. Nothing is saved automatically." : "");

    function controls() {
      const busy = !!task;
      q("run").disabled = busy || !q("confirm").checked;
      q("cancel").hidden = !busy || task.signal.aborted;
      q("clear").hidden = !items.length || busy;
      q("results").hidden = !items.length;
      q("prev").disabled = busy || index<=0;
      q("next").disabled = busy || index>=items.length-1;
      q("dismiss").disabled = q("select").disabled = busy;
      const page = Math.floor(index/PAGE), pages = Math.ceil(items.length/PAGE);
      q("pages").hidden = pages<2;
      q("page-prev").disabled = busy || page<=0;
      q("page-next").disabled = busy || page>=pages-1;
      q("left").textContent = items.length ? items.length + " left to check of " + total + (pages>1 ? " · page " + (page+1) + " of " + pages : "") +
        (hidden.length ? " · " + hidden.length + " later " + (hidden.length===1 ? "pair stays" : "pairs stay") + " hidden until this step reaches " + (hidden.length===1 ? "it" : "them") : "") : "";
      const waiting = !busy && !items.length && reader.clipId && saved()[reader.clipId];
      q("saved").hidden = busy || !!items.length || !(waiting || Object.keys(saved()).length);
      if (!q("saved").hidden) offer(waiting);
      q("use").hidden = !use || busy || q("pair").hidden;
      q("use-before").disabled = q("use-after").disabled = q("use").hidden;
    }
    function offer(row) {
      q("saved").replaceChildren();
      const p = doc.createElement("p");
      if (!row) {
        p.textContent = reader.clipId ? "An unfinished review is saved for a different clip. Open that clip to carry on with it." :
          "An unfinished review is saved, but this clip can't be checked against it.";
        q("saved").append(p); return;
      }
      p.textContent = "Unfinished review of this clip: " + row.items.length + " of " + row.total + " left.";
      const b = doc.createElement("button");
      b.type = "button"; b.dataset.scanResume = ""; b.textContent = "Carry on";
      b.onclick = () => {
        const again = saved()[reader.clipId];
        if (task || !visible() || !again) return;
        // Only what this step may already know. Later pairs are kept, counted and left hidden.
        const known = again.items.filter(p => p.end<=max && region(p.from,"normal") && region(p.to,"normal"));
        const later = again.items.filter(p => p.end>max);
        if (!known.length) { q("status").textContent = "The pairs left are all later than this step. Step on to see them."; return; }
        const at = known.findIndex(p => p.n>=(again.next || 0));
        total = again.total; hidden = later;
        update(known,Math.max(0,at));
        summary = "Carried on from your last review of this clip.";
        return read(preview);
      };
      q("saved").append(p,b);
    }
    // Written only when the player acts, so closing the panel or an interrupted scan leaves the last state alone.
    const keep = () => store(reader.clipId,items.length || hidden.length ? {total,next:items[index]?.n || 0,
      items:[...items,...hidden].map(({n,start,end,from,to}) => ({n,start,end,from:from.slice(),to:to.slice()}))} : null);
    function options() {
      const first = PAGE*Math.floor(index/PAGE);
      q("select").replaceChildren(...items.slice(first,first+PAGE).map(({start,end,n},i) => {
        const opt = doc.createElement("option");
        opt.value = String(first+i);
        opt.textContent = n + " / " + total + " · " + timestamp(start) + " – " + timestamp(end);
        return opt;
      }));
      q("select").value = String(index);
    }
    function resetViews() {
      q("pair").replaceChildren();
      q("pair").hidden = true;
      q("status").textContent = "";
      q("progress").hidden = true;
    }
    function update(list,selected=0) {
      resetViews();
      items = list;
      index = selected;
      if (!items.length) hidden = [];
      options();
      controls();
      onChange({items:items.map(({start,end,from,to})=>({start,end,from:from.slice(),to:to.slice()}))});
    }
    function cancel() {
      if (!task || task.signal.aborted) return;
      task.abort();
      update([]);
      q("status").textContent = "Cancelled. No results retained.";
    }
    // Check the generation after every seek, including cancellation during
    // the final preview. An old completion must never unlock a newer scan.
    async function read(action) {
      if (task || !visible()) return;
      const request = task = new AbortController();
      const current = () => request === task && !request.signal.aborted && visible();
      const previous = whenIdle(reader);
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      pending.set(reader,gate);
      resetViews();
      controls();
      onBusy(true);
      try {
        if (previous) await previous;
        if (!current()) return;
        await action(current,request.signal);
      } catch (error) {
        if (current()) q("status").textContent = error?.name === "ScanError" ? error.message : items.length ?
          "Could not show that pair. Choose another move or scan again." :
          "Could not scan this view. Check the overhead frame and try a shorter interval.";
      } finally {
        release();
        if (pending.get(reader)===gate) pending.delete(reader);
        if (task === request) {
          if (!current()) cancel();
          task = null;
          q("progress").hidden = true;
          controls();
          onBusy(false);
        }
      }
    }

    function view(frame,point,label) {
      const figure = doc.createElement("figure"), caption = doc.createElement("figcaption");
      caption.textContent = label + " · " + timestamp(frame.seconds);
      const image = doc.createElement("div"), ring = doc.createElement("span");
      ring.style.left = 100*point[0] + "%";
      ring.style.top = 100*point[1] + "%";
      frame.canvas.setAttribute("aria-label",caption.textContent + " · Check " +
        Math.round(100*point[0]) + "% across and " + Math.round(100*point[1]) + "% down");
      image.append(frame.canvas,ring);
      figure.append(caption,image);
      return figure;
    }
    async function preview(current) {
      const entry = items[index];
      q("status").textContent = "Reading both frames…";
      const before = await reader.read(entry.start);
      if (!current()) return;
      const after = await reader.read(entry.end);
      if (!current()) return;
      if (before.seconds !== entry.start || after.seconds !== entry.end) throw Error();
      q("pair").replaceChildren(view(before,entry.from,"Before"),view(after,entry.to,"After"));
      q("pair").hidden = false;
      q("status").textContent = summary;
    }
    function valid(item,start,end) {
      return item && Number.isFinite(item.start) && Number.isFinite(item.end) &&
        start<=item.start && item.start<item.end && item.end<=end &&
        region(item.from,"normal",board) && region(item.to,"normal",board);
    }
    q("run").onclick = () => {
      if (task || !visible() || !q("confirm").checked) return;
      update([]);
      const [start,end] = range();
      if (!Number.isFinite(max) || !Number.isFinite(start) || !Number.isFinite(end) || start<0 ||
          end-start<4-1e-9 || end-start>600+1e-9 || end>max || !Number.isFinite(reference.seconds) ||
          reference.seconds<0 || reference.seconds>max) {
        q("status").textContent = "Choose 4 to 600 seconds ending no later than " + timestamp(max) + ".";
        return;
      }
      return read(async (current,signal) => {
        q("status").textContent = "Scanning local video…";
        q("progress").removeAttribute("value");
        q("progress").hidden = false;
        const onProgress = ({done,total}) => {
          if (!current() || !(total>0)) return;
          q("progress").max = total;
          q("progress").value = done;
          q("status").textContent = "Checked " + done + " of " + total + " samples…";
        };
        const report = await root.WHGameFrameScan.scan({reader,reference,board,start,end,limit,cuts,signal,onProgress});
        if (!current()) return;
        if (!Array.isArray(report.candidates) || !report.candidates.every(item=>valid(item,start,end))) throw Error();
        q("progress").hidden = true;
        hidden = [];
        total = report.candidates.length;
        update(report.candidates.map((p,i)=>({...p,n:i+1})));
        if (items.length) keep();
        summary = report.samples + " samples checked." + (report.skipped ? " Excluded " + report.skipped + " unclear views." : "") +
          (report.truncated ? " Queue limit reached. Scan a shorter interval." : "");
        if (items.length) await preview(current);
        else q("status").textContent = summary + " No clear moves found. Check the footage manually.";
      });
    };
    function choose(i,dismiss=false) {
      if (task || !visible() || !items[i]) return;
      if (dismiss) {
        const next = items.filter((_,k)=>k!==i), later = hidden;
        update(next,Math.max(0,Math.min(i,next.length-1)));
        hidden = later;
        keep(); controls();
        if (!next.length) { q("status").textContent = "Queue complete."; return; }
      } else {
        index = i;
        options();
        keep();
      }
      return read(preview);
    }
    q("select").onchange = () => choose(+q("select").value);
    q("prev").onclick = () => choose(index-1);
    q("next").onclick = () => choose(index+1);
    q("page-prev").onclick = () => choose(PAGE*(Math.floor(index/PAGE)-1));
    q("page-next").onclick = () => choose(PAGE*(Math.floor(index/PAGE)+1));
    q("dismiss").onclick = () => choose(index,true);
    for (const [key,when] of [["before","start"],["after","end"]]) {
      q("use-"+key).onclick = () => {
        if (!task && visible() && !q("use").hidden && items[index]) return use(items[index][when]);
      };
    }
    q("cancel").onclick = cancel;
    q("clear").onclick = () => {
      if (task) return;
      update([]);
      store(reader.clipId,null);
      controls();
      q("status").textContent = "Queue cleared.";
    };
    const reset = () => { if (task) cancel(); else update([]); };
    q("start").oninput = q("end").oninput = q("confirm").onchange = reset;
    details.ontoggle = () => { if (!details.open) cancel(); };
    update([]);
    return {cancel,destroy() {
      reset();
      if (task) { task = null; onBusy(false); }
      details.remove();
    }};
  }
  root.WHGameFrameQueue = {mount,whenIdle};
})(typeof globalThis!=="undefined" ? globalThis : this);
