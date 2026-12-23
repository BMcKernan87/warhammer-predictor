/* Optional, local frame review. Raw media stays inside this Study session.
 * Only a reviewed region estimate can enter the ordinary map edit history. */
(function (root) {
  "use strict";
  const names = {left:"Left", centre:"Centre", right:"Right"};
  const orientations = {normal:"Left on screen is map left", reversed:"Left on screen is map right"};
  const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;
  const validPoint = p => Array.isArray(p) && p.length === 2 && fraction(p[0]) && fraction(p[1]);
  const full = [0,0,1,1];
  // The matcher and digest always see the original image. These edges only
  // locate its visible tabletop for an approximate horizontal third.
  function validBoard(board) {
    return Array.isArray(board) && board.length === 4 && board.every(fraction) &&
      board[2]-board[0] >= .1-Number.EPSILON && board[3]-board[1] >= .1-Number.EPSILON;
  }
  function region(point, orientation, board = full) {
    if (!validPoint(point) || !Object.hasOwn(orientations,orientation) || !validBoard(board)) return null;
    const [left,top,right,bottom] = board;
    if (point[0]<left || point[0]>right || point[1]<top || point[1]>bottom) return null;
    const across = (point[0]-left)/(right-left);
    const x = orientation === "normal" ? across : 1-across;
    return x < 1/3 ? "left" : x < 2/3 ? "centre" : "right";
  }
  function seconds(raw) {
    const text = typeof raw === "string" ? raw.trim().replace(/^\[(.+)\]$/,"$1") : "";
    if (!/^\d{1,6}(?::[0-5]\d){0,2}(?:\.\d{1,3})?$/.test(text)) return null;
    return text.split(":").reduce((n,v) => 60*n + Number(v),0);
  }
  function unique(frame, id) {
    const normalize = name => name.toLowerCase().replace(/^\d+\s*x?\s+/,"").replace(/\s*\([^)]*\)$/, "")
      .replace(/\s*[x×]\s*\d+$/,"").replace(/[^a-z0-9]+/g," ").trim();
    const unit = frame.units.find(u => u.id === id);
    return unit && frame.units.filter(u => u.side === unit.side && normalize(u.name) === normalize(unit.name)).length === 1 ? unit.id : "";
  }
  const clock = n => {
    const t = Math.floor(n), two = v => String(v).padStart(2,"0"), h = Math.floor(t/3600);
    return (h ? h + ":" + two(Math.floor(t/60)%60) : Math.floor(t/60)) + ":" + two(t%60);
  };
  // Clip time for a time in the full recording. Below zero, the moment came before the clip starts.
  const clipTime = (broadcast, start = 0) => broadcast == null ? null : +(broadcast-start).toFixed(3);
  /* A clip can also have parts taken out of the middle, such as an intermission (#126). `cuts` are those parts in the
   * full recording's time. Each kept stretch has its own offset; a moment inside a removed part has no clip time. */
  function timeline(start = 0, cuts = []) {
    const parts = [];
    let from = start, clip = 0;
    for (const [a,b] of cuts) { parts.push({from,to:a,clip}); clip = +(clip+a-from).toFixed(3); from = b; }
    parts.push({from,to:Infinity,clip});
    const joins = parts.slice(1).map(p => p.clip);
    return {
      joins,
      removed:t => t != null && cuts.some(([a,b]) => t >= a && t < b),
      toClip(t) {
        if (t == null) return null;
        if (t < start) return clipTime(t,start);
        const p = parts.find(p => t >= p.from && t < p.to);
        return p ? +(p.clip+t-p.from).toFixed(3) : null;
      },
      toRecording:t => { const p = parts.findLast(p => t >= p.clip) || parts[0]; return +(p.from+t-p.clip).toFixed(3); },
      // The latest clip time a step may show. Inside a removed part, that is the last picture before the join.
      limit(t) {
        const at = this.toClip(t);
        if (at != null || t == null) return at;
        return +(parts.find(p => t < p.from).clip-.001).toFixed(3);
      },
      between:(a,b) => a != null && b != null && joins.some(j => j > Math.min(a,b) && j <= Math.max(a,b))
    };
  }
  // "45:00-58:00, 1:20:00-1:24:30": in order, apart, and after the clip starts. null when it can't be read that way.
  function parseCuts(raw, start = 0) {
    const rows = String(raw || "").split(",").map(s => s.trim()).filter(Boolean).map(s => s.split(/\s*[-–]\s*/).map(seconds));
    let last = start;
    for (const r of rows) {
      if (r.length !== 2 || r.some(v => v == null) || r[0] <= last || r[1] <= r[0]) return null;
      last = r[1];
    }
    return rows;
  }
  const sourceRef = (image, start = 0, cuts = []) => (image.seconds == null ? "Still" : "Video " + image.seconds + "s" +
    (start || cuts.length ? " (recording " + clock(timeline(start,cuts).toRecording(image.seconds)) + ")" : "")) + " · SHA-256 " + image.hash;
  const percent = n => +(100*n).toFixed(1) + "%";

  // A reference is one reviewed, hand-marked patch from the preceding step.
  // Never follow a previous machine suggestion recursively or cross a rewind.
  function session() {
    let anchor, cursor = -1;
    function clear() {
      anchor?.video?.destroy();
      anchor = null;
    }
    function mount(host, {frame,focus,step,edits,save,stop}) {
      const index = frame.stepIndex;
      if (index < cursor || (anchor && (index > anchor.index+1 ||
          !edits.observations.some(o => o.occurredAtEventId === anchor.eventId &&
            o.subjectId === anchor.unitId && o.kind === "position" && o.sourceRef === anchor.ref &&
            o.evidence === anchor.evidence && o.value === anchor.value)))) clear();
      cursor = index;
      if (frame.simulation || !frame.units.length || !["40k","aos"].includes(frame.system)) return;
      let previous = anchor?.index === index-1 ? anchor : null;
      // The step's transcript time counts from the start of the full recording; a trimmed clip has its own clock.
      const broadcast = seconds(step.ts);
      let start = previous?.video?.clipStart || 0, cuts = previous?.video?.cuts || [];
      let line = timeline(start,cuts), limit = line.limit(broadcast);
      const doc = host.ownerDocument;
      const panel = doc.createElement("details");
      panel.className = "pip-frame";
      panel.dataset.frameReview = "";
      if (anchor?.index === index) panel.dataset.anchor = "";
      panel.innerHTML = `<summary>Review a screenshot or video frame</summary>
        <p class="src">Use a local file you have permission to study. Check that the image belongs to this step. A hand-marked frame stays available for the next step in Study. Your saved map contains the reviewed change and reference only.</p>
        <label>Screenshot or video<input type="file" data-frame-file accept="image/png,image/jpeg,video/mp4,video/webm"></label>
        <div data-frame-video hidden>
          <label>Clip starts at, in the full recording<input type="text" data-frame-start inputmode="numeric" placeholder="0 if it isn't trimmed"></label>
          <label>Parts removed from the clip, in the full recording<input type="text" data-frame-cuts placeholder="45:00-58:00 if there was a break"></label>
          <p class="src" role="status" data-frame-sync></p>
          <label>Video time at this step<input type="text" data-frame-time inputmode="decimal" placeholder="Seconds or MM:SS"></label>
          <button type="button" class="lnk" data-frame-read>Show this frame</button>
        </div>
        <p class="src" role="status" data-frame-message></p>
        <div data-frame-body hidden>
          <div data-frame-queue></div>
          <div class="frame-grid">
            <div>
              <p class="src" data-frame-ref></p>
              <div data-frame-photo><span data-frame-area></span><span data-frame-dot hidden></span><span data-frame-other-dot hidden></span></div>
              <div class="coach-bar">
                <button type="button" class="lnk" data-frame-bounds>Mark board edges</button>
                <button type="button" class="lnk" data-frame-reuse hidden>Reuse previous edges</button>
                <button type="button" class="lnk" data-frame-full hidden>Use whole image</button>
                <button type="button" class="lnk" data-frame-other hidden>Mark other squad</button>
                <button type="button" class="lnk" data-frame-other-clear hidden>Clear other mark</button>
              </div>
              <p class="src" role="status" data-frame-guide></p>
              <p data-frame-match role="status"></p>
              <button type="button" class="lnk" data-frame-track hidden disabled>Check between frames</button>
              <button type="button" class="lnk" data-frame-identity hidden disabled>Check squad identity</button>
              <p class="src" role="status" data-frame-progress></p>
              <div data-frame-strip></div>
              <details data-frame-before hidden><summary>Compare with the previous frame</summary>
                <p class="src" data-frame-prior></p><div class="frame-prior-photo"><span data-frame-prior-dot hidden></span><span data-frame-prior-other hidden></span></div>
              </details>
            </div>
            <div>
              <label>Visible unit<select data-frame-unit></select></label>
              <label>Full board view<select data-frame-orientation></select></label>
              <p class="src">Use a complete overhead view. Mark the board edges to exclude score panels. Leave cropped or angled views unresolved.</p>
              <label>Estimated region<select data-frame-region></select></label>
              <p class="src" data-frame-change></p>
              <label class="pip-out" data-frame-return hidden><input type="checkbox" data-frame-active>I also verified that this unit is active again.</label>
              <label class="pip-out" data-frame-verification hidden><input type="checkbox" data-frame-verify>I verified this numbered squad. Similar squads can swap places off camera.</label>
              <label class="pip-out"><input type="checkbox" data-frame-confirm>I checked the unit, board edges, region and timing at this step.</label>
              <div data-frame-batch hidden></div>
              <div class="coach-bar">
                <button type="button" class="lnk" data-frame-more disabled>Keep this mark and add another squad</button>
                <button type="button" class="go sm" data-frame-save disabled>Accept estimate</button>
                <button type="button" class="lnk" data-frame-skip>Leave unchanged</button>
              </div>
            </div>
          </div>
        </div>
        <button type="button" class="lnk" data-frame-clear hidden>Forget local frames</button>`;
      host.append(panel);
      const q = name => panel.querySelector("[data-frame-"+name+"]");
      const option = (key,value,label) => {
        const o = doc.createElement("option");
        o.value = value; o.textContent = label; q(key).append(o);
      };
      option("unit","","Choose the visible squad");
      frame.units.forEach((u,i) => option("unit",u.id,(i+1)+" · "+u.name+" · "+u.side));
      option("orientation","","Unclear or partial view");
      option("region","","No estimate");
      for (const [k,v] of Object.entries(orientations)) option("orientation",k,v);
      for (const [k,v] of Object.entries(names)) option("region",k,v);
      const unit = () => frame.units.find(u => u.id === q("unit").value);
      const say = text => { q("message").textContent = text; };
      let image, point, matched, reader = previous?.video, busy = false, disposed = false;
      let board = full, picking = false, corner, cursorPoint;
      let batch = []; // squads already marked and checked in this same picture (#125), saved together
      let times = [], tracking = false, generation = 0, checkedSamples = 0;
      const identity = root.WHGameFrameIdentity;
      let other = null, identityTimes = [], identityResult = null;
      let queue, scanning = false;
      const abort = new AbortController();
      const live = () => !disposed && host.contains(panel);
      const editor = host.closest("[data-map-editor]");
      const cancelScan = () => queue?.cancel();
      function mountQueue() {
        const open = q("scan")?.open;
        queue?.destroy();
        queue = null;
        if (reader?.kind !== "video" || !root.WHGameFrameScan || !root.WHGameFrameQueue ||
            reader.duration<=4 || (limit!=null && limit<4)) return;
        // Reuse only the selected time. Explicitly bypass all automatic
        // identity and point suggestions for a queue selection.
        queue = root.WHGameFrameQueue.mount(q("queue"),{
          reader,reference:image,board,limit,clipStart:start,recording:line.toRecording,cuts:line.joins,
          active:() => live() && panel.open && editor?.open !== false && !picking && !busy && !tracking,
          onBusy(value) {
            scanning = value;
            if (!live()) return;
            q("read").disabled = busy || tracking || scanning;
            q("confirm").checked = q("verify").checked = false;
            trackControls();
            enable();
          },
          async use(time) {
            q("time").value = String(time);
            await load(false,board);
            if (live() && image?.seconds === time) image.canvas.focus();
          }
        });
        if (open) q("scan").open = true;
      }
      function syncNote() {
        const t = seconds(q("time").value), end = reader?.duration;
        q("sync").textContent = line.removed(broadcast) ? "This step is at " + clock(broadcast) + ", inside a part removed from this clip, so the clip can't show it. Only pictures from before the join at " + clock(limit) + " can be used." +
          (t != null ? " Chosen frame · " + clock(t) + " in the clip, " + clock(line.toRecording(t)) + " in the recording." : "") :
          limit != null && limit < 0 ? "This step is at " + clock(broadcast) + ", before the clip starts, so the clip can't show it yet." :
          (broadcast == null ? "" : "This step is at " + clock(broadcast) + (start || cuts.length ? " in the recording and " + clock(limit) + " in this clip. " : ". ") +
            (Number.isFinite(end) && limit >= end ? "The clip ends at " + clock(end) + ", before this step. Choose an earlier frame or another clip. " : "")) +
          ((start || cuts.length) && t != null ? "Chosen frame · " + clock(t) + " in the clip, " + clock(line.toRecording(t)) + " in the recording." : "");
      }
      function setStart() {
        const raw = q("start").value.trim(), next = raw ? seconds(raw) : 0;
        if (next == null) { say("Enter the clip's start as HH:MM:SS, MM:SS or seconds."); return; }
        const parts = parseCuts(q("cuts").value,next);
        if (!parts) { say("Write each removed part as its start and end in the full recording, such as 45:00-58:00, in order and after the clip starts."); return; }
        resetImage();
        start = next; cuts = parts;
        line = timeline(start,cuts);
        if (reader) { reader.clipStart = start; reader.cuts = cuts; }
        limit = line.limit(broadcast);
        videoControls();
        say("Clip times set. Show a frame to continue.");
      }
      function videoControls() {
        q("video").hidden = reader?.kind !== "video";
        // A moment that was cut out has no picture. Leave the time empty rather than offer a nearby one as this step.
        q("time").value = limit == null || limit < 0 || line.removed(broadcast) ? "" : String(limit);
        q("cuts").value = cuts.map(c => c.map(clock).join("-")).join(", ");
        q("start").value = start ? clock(start) : "";
        syncNote();
        q("clear").hidden = !anchor && !reader;
      }
      videoControls();
      if (previous) say("A reviewed sample is available. Choose the next frame from the same view.");
      else if (anchor) say("Sample retained locally for comparison at the next step. Closing Study clears it.");
      function resetImage(keepQueue=false) {
        if (!keepQueue) { queue?.destroy(); queue = null; }
        times = identityTimes = [];
        other = null;
        if (batch.length) { batch = []; drawBatch(); }
        cancelTrack();
        image = point = null;
        board = full;
        picking = false;
        corner = cursorPoint = null;
        matched = false;
        q("photo").querySelector("canvas")?.remove();
        q("before").querySelector("canvas")?.remove();
        q("before").hidden = true;
        q("before").open = false;
        q("dot").hidden = q("other-dot").hidden = q("prior-other").hidden = q("body").hidden = true;
        q("verify").checked = false;
        q("region").value = q("orientation").value = q("unit").value = "";
        q("confirm").checked = q("active").checked = false;
        q("save").disabled = true;
        for (const k of ["ref","match","change","prior"]) q(k).textContent = "";
      }
      function closeReader() {
        if (reader && reader !== anchor?.video) reader.destroy();
        reader = null;
      }
      function forget() {
        closeReader(); clear(); previous = null; resetImage();
        q("file").value = "";
        delete panel.dataset.anchor;
        videoControls();
        say("Local frames cleared. No map change made.");
      }
      // Re-seeking can yield slightly different pixels at the same time.
      // Keep a failed check binding for both the frame and that local seek.
      function previousCheck() {
        if (!previous || !image) return;
        const byFrame = previous.checks.get(image.hash);
        const byTime = reader && reader === previous.video && previous.checks.get(image.seconds);
        return byTime === "failed" ? byTime : byFrame || byTime;
      }
      const needsVerification = u => !!u && (!unique(frame,u.id) || previousCheck() ||
        (u.id === previous?.unitId && (!previous.unique || previous.other)));
      function canSave() {
        const u = unit();
        return live() && !busy && !tracking && !scanning && !picking && image && region(point,q("orientation").value,board) &&
          Object.hasOwn(names,q("region").value) && u && (u.status === "active" || q("active").checked) &&
          !batch.some(b => b.unit.id === u.id || (identity && !identity.separated(b.point,point,image.height))) &&
          (!needsVerification(u) || q("verify").checked) &&
          q("confirm").checked && (!matched || (anchor && u.id === anchor.unitId && anchor.orientation === q("orientation").value));
      }
      // Nothing half-marked may be left behind: either the open mark is complete, or there is none.
      const blank = () => !point && !q("unit").value && !busy && !tracking && !scanning && !picking && live();
      const enable = () => {
        const ok = canSave();
        q("save").disabled = !(ok || (batch.length && blank()));
        q("save").textContent = batch.length ? "Save " + (batch.length+(ok ? 1 : 0)) + " squad" + (batch.length+(ok ? 1 : 0) === 1 ? "" : "s") + " as one change" : "Accept estimate";
        q("more").disabled = !ok;
      };
      function drawBatch() {
        const host = q("batch");
        host.hidden = !batch.length;
        host.replaceChildren();
        for (const o of q("unit").options) o.disabled = batch.some(b => b.unit.id === o.value);
        for (const el of q("photo").querySelectorAll("[data-frame-kept]")) el.remove();
        if (!batch.length) return;
        const title = doc.createElement("p"), ul = doc.createElement("ul");
        title.textContent = "Marked in this picture";
        for (const b of batch) {
          const li = doc.createElement("li"), drop = doc.createElement("button"), pin = doc.createElement("span");
          li.textContent = b.label + " · " + names[b.value] + " ";
          drop.type = "button"; drop.className = "lnk"; drop.textContent = "Remove"; drop.dataset.frameDrop = b.unit.id;
          drop.setAttribute("aria-label","Remove the mark for " + b.label);
          drop.onclick = () => { batch = batch.filter(x => x !== b); drawBatch(); preview(); q("unit").focus(); };
          li.append(drop); ul.append(li);
          pin.dataset.frameKept = b.unit.id; pin.title = b.label;
          pin.style.left = percent(b.point[0]); pin.style.top = percent(b.point[1]);
          q("photo").append(pin);
        }
        host.append(title,ul);
      }
      function preview() {
        q("confirm").checked = q("verify").checked = false;
        const u = unit(), estimate = q("region").value;
        q("verification").hidden = !point || !needsVerification(u);
        q("other").hidden = !identity || !point || matched || picking === "board" ||
          !region(point,"normal",board) || reader?.kind !== "video";
        q("other-clear").hidden = !!picking || !other;
        q("return").hidden = !u || u.status === "active";
        q("area").classList.toggle("frame-thirds",!picking && !!q("orientation").value);
        q("region").disabled = picking || !region(point,q("orientation").value,board) ||
          (matched && q("orientation").value !== anchor?.orientation);
        const old = u?.pos ? "Board point" : names[u?.region] || (u?.region ? "Deployment zone" : "Unknown position");
        let reason = picking === "other" ? "Choose a different squad for comparison or cancel." :
          picking ? "Finish marking the board or cancel." :
          !u ? "Choose a squad by its number. Similar names need your review." :
          !point ? "Mark the unit in the image." :
          batch.some(b => identity && !identity.separated(b.point,point,image.height)) ? "This spot is already marked for another squad." :
          !region(point,"normal",board) ? "The mark is outside the board. Check the edges or mark the unit again." :
          !q("orientation").value ? "Confirm the full board orientation before estimating." :
          matched && q("orientation").value !== anchor?.orientation ? "The viewpoint changed. Mark this unit yourself." :
          !estimate ? "Choose a region or leave unchanged." :
          matched ? "Previous frame · " + names[previous.value] + " → " + names[estimate] + " estimate. Current map · " + old + "." :
          old + " → " + names[estimate] + " estimate.";
        if (u && estimate && u.pos) reason += " This replaces the point with a broad region in your reviewed map.";
        if (u && u.status !== "active") reason += " Current status · " + u.status + ". A picture alone cannot establish a return.";
        q("change").textContent = reason;
        trackControls();
        enable();
      }
      function dot(p,key="dot") {
        q(key).hidden = !p;
        if (p) {
          q(key).style.left = percent(p[0]);
          q(key).style.top = percent(p[1]);
        }
      }
      function mark(p, automatic = false) {
        cancelScan();
        if (other && !identity.separated(p,other,image.height)) {
          q("guide").textContent = "Mark your squad away from the blue square or clear the other mark first.";
          preview();
          return;
        }
        if (!automatic) {
          cancelTrack();
          times = identityTimes = [];
        }
        point = p;
        matched = automatic;
        q("region").value = region(p,q("orientation").value,board) || "";
        q("match").textContent = (automatic ? "Possible match" : "Your mark") + " · " + percent(p[0]) + " across, " + percent(p[1]) + " down.";
        boardControls();
      }
      function boardControls() {
        q("queue").hidden = !!picking;
        const [l,t,r,b] = board;
        const area = q("area");
        Object.assign(area.style,{left:percent(l),top:percent(t),width:percent(r-l),height:percent(b-t)});
        area.classList.toggle("frame-inset",board !== full);
        area.hidden = picking === "board";
        q("bounds").hidden = picking === "other";
        q("other").textContent = picking === "other" ? "Cancel other mark" : other ? "Replace other mark" : "Mark other squad";
        q("bounds").textContent = picking ? "Cancel board selection" : "Mark board edges";
        q("reuse").hidden = picking || !previous || previous.board === full || board === previous.board ||
          image.height !== previous.pixels.height;
        q("full").hidden = picking || board === full;
        q("guide").textContent = picking === "other" ?
          "Mark a different visible squad for comparison. Tap or use arrow keys and Enter. Escape cancels." :
          picking ?
          "Select " + (corner ? "the opposite corner" : "one corner") + " of the whole board. Tap or use arrow keys and Enter." :
          other ? "Gold circle · your squad. Blue square · other squad for comparison only." :
          (board !== full ? "Check the outlined board. " : "") +
          "Tap the unit or use arrow keys to mark it. Shift moves farther.";
        image.canvas.setAttribute("aria-label",picking ? q("guide").textContent : "Mark the visible unit with arrow keys");
        dot(picking === "board" ? cursorPoint : point);
        dot(picking === "other" ? cursorPoint : other,"other-dot");
        preview();
      }
      function setBoard(next) {
        if (next && other && !region(other,"normal",next)) {
          q("guide").textContent = "Include the other squad in the board or cancel and clear its mark first.";
          return;
        }
        picking = false;
        corner = cursorPoint = null;
        if (next) {
          cancelTrack();
          board = next;
          mountQueue();
          if (matched) {
            matched = false;
            point = null;
            q("match").textContent = "Board changed. Mark the unit yourself.";
          }
          q("region").value = region(point,q("orientation").value,board) || "";
        }
        boardControls();
      }
      function select(p) {
        if (!validPoint(p)) return;
        if (!picking) return mark(p);
        if (picking === "other") {
          if (!region(p,"normal",board) || !identity.separated(point,p,image.height)) {
            q("guide").textContent = "Choose a separate squad inside the board, away from the gold mark.";
            return;
          }
          other = p;
          setBoard(null);
          return;
        }
        if (!corner) {
          corner = cursorPoint = p;
          boardControls();
          return;
        }
        const box = [Math.min(p[0],corner[0]),Math.min(p[1],corner[1]),
          Math.max(p[0],corner[0]),Math.max(p[1],corner[1])];
        if (!validBoard(box)) {
          q("guide").textContent = "Choose the opposite corner. The board must span at least 10% of each image dimension.";
          return;
        }
        setBoard(box);
      }
      q("bounds").onclick = () => {
        if (picking) return setBoard(null);
        cancelScan();
        if (tracking) cancelTrack();
        picking = "board";
        cursorPoint = [.5,.5];
        boardControls();
        image.canvas.focus();
      };
      q("other").onclick = () => {
        if (q("other").hidden) return;
        if (picking) return setBoard(null);
        cancelScan();
        picking = "other";
        cursorPoint = other || point;
        boardControls();
        image.canvas.focus();
      };
      q("other-clear").onclick = () => { other = null; setBoard(null); };
      q("full").onclick = () => setBoard(full);
      q("reuse").onclick = () => {
        if (previous && !q("reuse").hidden) setBoard(previous.board);
      };
      function show(next,manualBoard) {
        image = next;
        const canvas = image.canvas;
        q("photo").prepend(canvas);
        canvas.tabIndex = 0;
        canvas.onclick = e => {
          const b = canvas.getBoundingClientRect();
          select([(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height]);
        };
        canvas.onkeydown = e => {
          if (picking && e.key === "Enter") { e.preventDefault(); select(cursorPoint); return; }
          if (picking && e.key === "Escape") { e.preventDefault(); setBoard(null); return; }
          const delta = {ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
          if (!Array.isArray(delta)) return;
          e.preventDefault();
          const start = picking ? cursorPoint : point || [.5,.5];
          const p = start.map((v,k) => Math.max(0,Math.min(1,v + delta[k]*(e.shiftKey ? .1 : .01))));
          if (picking) { cursorPoint = p; dot(p,picking === "other" ? "other-dot" : "dot"); }
          else mark(p);
        };
        q("ref").textContent = (image.seconds == null ? "Screenshot" : "Video · " + image.seconds + "s") +
          " · Frame " + image.hash.slice(0,12) + " · Step " + (index+1);
        q("body").hidden = false;
        if (manualBoard) {
          board = manualBoard;
          q("match").textContent = "Choose the squad and mark it by hand. Check this frame against the current step.";
          boardControls();
          return;
        }
        q("unit").value = unique(frame,focus || frame.action?.actorId) || "";
        q("match").textContent = "Mark a distinct unit to compare it with the next step.";
        if (previous && anchor === previous) {
          const prior = frame.units.find(u => u.id === previous.unitId);
          const photo = q("before").querySelector(".frame-prior-photo");
          photo.prepend(previous.canvas);
          dot(previous.point,"prior-dot");
          dot(previous.other,"prior-other");
          q("before").hidden = false;
          q("prior").textContent = previous.name + " · " + names[previous.value] + " · Frame " + previous.hash.slice(0,12) +
            (previous.other ? " · Gold circle marks your squad. Blue square marks the other squad." : "");
          // Two sides of a removed part are different moments and may be different views. Nothing carries across.
          const joined = reader?.kind === "video" && line.between(previous.seconds,image.seconds);
          const later = previous.seconds == null || image.seconds == null || image.seconds > previous.seconds;
          const eligible = prior?.status === "active" && later && image.hash !== previous.hash;
          const retained = eligible && !joined && reader?.kind === "video" && reader === previous.video &&
            previous.pixels.height === image.height;
          const duplicate = prior && (!previous.unique || !unique(frame,prior.id));
          const checked = previousCheck();
          const guarded = joined || duplicate || previous.other || checked;
          if (retained && identity && checked !== "failed") identityTimes = identity.times(previous.seconds,image.seconds);
          const match = eligible && !guarded ? root.WHGameFrameMatch.match(previous.pixels,image,previous.point) : null;
          if (match?.point) {
            board = previous.board;
            q("unit").value = prior.id;
            mark(match.point,true);
          } else {
            if (duplicate) q("unit").value = "";
            const reason = joined ? "A part of the recording was removed between these two frames." : checked === "failed" ? "Squad identity unresolved." :
              guarded ? "Check the previous squad number and compare the two views." :
              match?.reason || "No eligible later view.";
            q("match").textContent = reason + " Mark manually or leave unchanged.";
            if (match && retained && root.WHGameFrameMotion) {
              times = root.WHGameFrameMotion.times(previous.seconds,image.seconds);
              if (!times.length) q("match").textContent += " Movement checks need two views 1.5–15 seconds apart.";
            }
          }
        }
        boardControls();
        mountQueue();
      }
      function cancelTrack() {
        generation++;
        checkedSamples = 0;
        identityResult = null;
        q("strip").replaceChildren();
        q("progress").textContent = "";
        q("track").hidden = q("track").disabled = true;
        q("identity").hidden = q("identity").disabled = true;
      }
      function trackControls() {
        q("track").hidden = !times.length || !!point || !!picking || !!checkedSamples;
        q("identity").hidden = !identityTimes.length || !!picking || !!checkedSamples;
        if ((q("track").hidden && q("identity").hidden) || tracking) return;
        const need = unit()?.id !== previous.unitId ? "Select the previous squad · " +
          [...q("unit").options].find(o => o.value === previous.unitId).textContent :
          q("orientation").value !== previous.orientation ? "Confirm the same overhead orientation." :
          board === previous.board ? "" : previous.board === full ? "Use the whole image only if the view is unchanged." :
          "Reuse the previous edges only if the view is unchanged.";
        q("track").disabled = scanning || !!need || q("track").hidden;
        q("identity").disabled = scanning || !!need || q("identity").hidden;
        q("progress").textContent = need || (identityTimes.length ?
          "After a camera cut or with similar squads, compare " + identityTimes.length + " local samples for identity." :
          "Check " + times.length + " local samples for a possible placement.");
      }
      // Motion follows a direct miss. An explicit identity check supersedes
      // any earlier hint, including when the check fails or is interrupted.
      async function inspect(checkIdentity) {
        const offsets = checkIdentity ? identityTimes : times;
        const id = generation, prior = previous, video = reader, end = image;
        const remember = state => prior.checks.set(end.hash,state).set(end.seconds,state);
        const valid = () => live() && panel.open && host.closest("[data-map-editor]")?.open !== false &&
          id === generation && prior && prior === anchor &&
          video === prior.video && video === reader && end && end === image && seconds(q("time").value) === end.seconds &&
          (!point || checkIdentity && matched) && !picking && unit()?.id === prior.unitId && unit().status === "active" &&
          prior.orientation === q("orientation").value && board === prior.board;
        if (busy || tracking || q(checkIdentity ? "identity" : "track").disabled || !valid() ||
            offsets.length < 2 || offsets.length > 29 ||
            !offsets.every((s,i) => s > (i ? offsets[i-1] : prior.seconds) && s < end.seconds)) return;
        stop();
        tracking = q("read").disabled = q("track").disabled = q("identity").disabled = q("confirm").disabled = true;
        if (checkIdentity) {
          remember("pending");
          times = [];
          point = null;
          matched = false;
          dot(null);
          q("region").value = "";
          q("match").textContent = "Identity unverified. Check the squad before marking it.";
        }
        preview();
        const frames = [prior.pixels], strip = doc.createDocumentFragment();
        const samples = [1,2,3].map(n => Math.round(n*(offsets.length+1)/4)-1);
        try {
          const pending = root.WHGameFrameQueue?.whenIdle(video);
          if (pending) await pending;
          if (!valid()) return;
          for (const [i,time] of offsets.entries()) {
            q("progress").textContent = "Checking sample " + (i+1) + " of " + offsets.length + "…";
            const {width,height,data,canvas,seconds:offset} = await video.read(time);
            if (!valid()) return;
            if (offset !== time) throw Error("Unexpected sample time.");
            frames.push({width,height,data});
            if (samples.includes(i)) {
              const button = doc.createElement("button");
              button.type = "button";
              button.setAttribute("aria-pressed","false");
              button.setAttribute("aria-label","Enlarge or shrink the view at " + time + " seconds");
              button.onclick = () => {
                const expand = button.getAttribute("aria-pressed") === "false";
                for (const other of q("strip").children)
                  other.setAttribute("aria-pressed",String(expand && other === button));
              };
              button.append(canvas,time + "s");
              strip.append(button);
            }
          }
          const result = checkIdentity ? identity.check([...frames,end],prior.point,board,prior.other) :
            root.WHGameFrameMotion.recover([...frames,end],prior.point,board);
          checkedSamples = offsets.length;
          q("strip").replaceChildren(strip);
          const possible = !!region(result.point,prior.orientation,board);
          let guidance = "Verify the squad and watch for temporary placements.";
          if (checkIdentity) {
            identityResult = result;
            remember(possible ? "review" : "failed");
            identityTimes = [];
            const returned = offsets[result.returned-1];
            guidance = !possible ? "Squad identity unresolved." :
              result.cut ? "Camera cut. " + (Number.isFinite(returned) ? "Board visible again at " + returned + "s. " : "") +
              "Check for off-camera swaps." : "No cut detected in the samples. Check the squad number.";
          }
          q("progress").textContent = "Checked " + offsets.length + " samples. Tap a view to enlarge. " + guidance;
          if (possible) {
            mark(result.point,true);
            if (checkIdentity && result.reason) q("match").textContent += " " + result.reason;
          } else q("match").textContent = result.reason + " Mark manually or leave unchanged.";
        } catch {
          if (valid()) {
            if (checkIdentity) {
              remember("failed");
              identityTimes = [];
              q("progress").textContent = "";
            }
            q("match").textContent = "Could not compare the interval. Mark manually or leave unchanged.";
          }
        } finally {
          tracking = q("confirm").disabled = false;
          if (live() && !busy) {
            q("read").disabled = false;
            trackControls();
            enable();
          }
        }
      }
      q("track").onclick = () => inspect(false);
      q("identity").onclick = () => inspect(true);
      function working(value) {
        busy = value;
        for (const key of ["file","time","start","cuts","read","clear"]) q(key).disabled = value;
        enable();
      }
      async function load(replace,manualBoard) {
        if (!live() || busy) return;
        resetImage(!!manualBoard); working(true); stop();
        try {
          if (replace) {
            closeReader();
            const file = q("file").files[0];
            q("file").value = "";
            if (!file) return;
            say("Opening local file…");
            const opened = await root.WHGameFrameMedia.open(file,{signal:abort.signal});
            if (!live()) { opened.destroy(); return; }
            reader = opened;
            videoControls();
            if (reader.kind === "video") {
              start = 0; cuts = []; line = timeline(); limit = broadcast; videoControls();
              say(limit == null ? "Choose a time known at this step." : "Use the replay time or an earlier frame from the same timeline.");
              return;
            }
          }
          if (!reader) return;
          if (reader.kind === "video" && limit != null && limit < 0) { say("This clip starts after the current step, so none of it can be shown yet."); return; }
          const time = reader.kind === "video" ? seconds(q("time").value) : null;
          if (reader.kind === "video" && line.removed(broadcast) && time > limit) {
            say("This step falls inside a part removed from the clip. Choose a frame from before the join at " + clock(limit) + ", or use a screenshot."); return;
          }
          if (reader.kind === "video" && (time == null || time >= reader.duration || (limit != null && time > limit))) {
            say("Choose a valid time within the video" + (limit == null ? "." : " up to " + limit + "s."));
            return;
          }
          say("Reading one frame…");
          const pending = root.WHGameFrameQueue?.whenIdle(reader);
          if (pending) await pending;
          if (!live()) return;
          let result = await reader.read(time);
          if (!live()) return;
          // A browser can emit seeked while still displaying the previous
          // picture. Retry that same time once. Identical frames still
          // cannot seed a match or an interval search.
          if (time != null && previous?.video === reader && time > previous.seconds && result.hash === previous.hash) {
            result = await reader.read(time);
            if (!live()) return;
          }
          say("Similar units can look identical. Check the squad number and viewpoint." +
            (time == null ? "" : " At a camera cut, verify the preview or use a screenshot."));
          show(result,manualBoard);
        } catch (err) {
          if (live()) { resetImage(); say(err.message || "Could not read this frame."); }
        } finally {
          if (live()) {
            if (reader?.kind === "image") closeReader();
            q("clear").hidden = !image && !anchor && !reader;
            q("video").hidden = reader?.kind !== "video";
            working(false);
          }
        }
      }
      panel.addEventListener("focusin",stop);
      panel.addEventListener("click",stop);
      panel.addEventListener("toggle",() => {
        if (!panel.open) {
          cancelScan();
          if (tracking) cancelTrack();
        }
      });
      const editorToggle = () => { if (!editor.open) cancelScan(); };
      editor?.addEventListener("toggle",editorToggle);
      q("file").onchange = () => load(true);
      q("read").onclick = () => load(false);
      q("start").onchange = q("cuts").onchange = setStart;
      q("time").oninput = () => { resetImage(); syncNote(); say("Show the new frame before accepting an estimate."); };
      q("unit").onchange = () => {
        cancelScan();
        if (tracking || unit()?.id !== previous?.unitId) cancelTrack();
        q("active").checked = false;
        if (matched && unit()?.id !== previous?.unitId) {
          point = null; matched = false; q("dot").hidden = true;
          q("region").value = ""; q("match").textContent = "Unit changed. Mark it in the image.";
        }
        preview();
      };
      q("orientation").onchange = () => {
        cancelScan();
        if (tracking) cancelTrack();
        q("region").value = matched && anchor?.orientation !== q("orientation").value ? "" : region(point,q("orientation").value,board) || "";
        preview();
      };
      q("active").onchange = q("region").onchange = preview;
      q("verify").onchange = q("confirm").onchange = enable;
      q("clear").onclick = q("skip").onclick = forget;
      // One reviewed squad: what will be stored, and what the next step may compare against.
      function reviewed() {
        const u = unit(), value = q("region").value, orientation = q("orientation").value;
        const ref = sourceRef(image,start,cuts);
        const comparison = matched && identityResult ? anchor.other : other;
        const evidence = [matched ? "Reviewed visual match to " + anchor.hash : "Hand-marked frame",
          ...(matched && checkedSamples ?
            ["Video " + anchor.seconds + "–" + image.seconds + "s · " + checkedSamples + " intermediate samples"] : []),
          ...(needsVerification(u) ? ["Verified squad identity"] : []),
          ...(matched && identityResult ? [identityResult.cut ? "Camera cut" : "No sampled cut",
            identityResult.moved ? "Moved" : "Same spot"] : []),
          ...(comparison ? ["Other squad " + comparison.map(percent).join(", ")] : []),
          percent(point[0]) + " across, " + percent(point[1]) + " down", orientations[orientation],
          ...(board === full ? [] : ["Board edges (left, top, right, bottom) " + board.map(percent).join(", ")]),
          region(point,orientation,board) !== value ? "Region adjusted in review" : "Approximate board third"].join(" · ");
        const position = {kind:"position",subjectId:u.id,value,precision:"region",provenance:"user-estimate",sourceRef:ref,evidence};
        const updates = [position];
        if (u.status !== "active") updates.unshift({kind:"status",subjectId:u.id,value:"active",precision:"unknown",
          provenance:"user-observation",sourceRef:ref,evidence:"I confirmed this unit was active at this step."});
        return {unit:u,label:[...q("unit").options].find(o => o.value === u.id).textContent,point,value,orientation,board,matched,other,ref,evidence,updates};
      }
      q("more").onclick = () => {
        if (!canSave()) return;
        batch.push(reviewed());
        point = other = null; matched = false; times = identityTimes = [];
        cancelTrack();
        q("unit").value = q("region").value = "";
        q("confirm").checked = q("active").checked = q("verify").checked = false;
        q("match").textContent = "Kept. Choose the next squad and mark it in the same picture.";
        drawBatch();
        boardControls();
        q("unit").focus();
      };
      q("save").onclick = () => {
        const list = [...batch,...(canSave() ? [reviewed()] : blank() ? [] : [null])];
        if (!list.length || list.includes(null)) return;
        const updates = list.flatMap(b => b.updates), last = list.at(-1);
        const retained = edits.observations.filter(o => !(o.occurredAtEventId === step.eventId &&
          o.availableAtEventId === step.eventId && updates.some(row => row.subjectId === o.subjectId && row.kind === o.kind)));
        const {width,height,data,seconds,hash,canvas} = image;
        canvas.onclick = canvas.onkeydown = null;
        canvas.removeAttribute("tabindex");
        canvas.setAttribute("aria-label","Previous frame with the reviewed mark");
        const video = !last.matched && reader?.kind === "video" ? reader : null;
        if (last.matched) closeReader();
        if (anchor?.video !== video) clear();
        const u = last.unit;
        anchor = last.matched ? null : {index,eventId:step.eventId,unitId:u.id,unique:!!unique(frame,u.id),orientation:last.orientation,point:last.point,board:last.board,
          value:last.value,name:u.name,canvas,pixels:{width,height,data},hash,seconds,video,ref:last.ref,evidence:last.evidence,other:last.other,checks:new Map()};
        batch = [];
        save({...edits,observations:[...retained,...updates]});
      };
      return () => {
        disposed = true;
        editor?.removeEventListener("toggle",editorToggle);
        if (!reader || reader !== anchor?.video) abort.abort();
        previous = null;
        closeReader();
        resetImage();
      };
    }
    return {mount,clear};
  }
  const api = {timeline,parseCuts,session,region,seconds,validBoard,clipTime,clock,sourceRef};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameFrameReview = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
