/* Compare two translations of the same source formation. The diagram
 * follows one base at a time, but a prediction covers every living base. */
(function (root) {
  "use strict";
  const directions = ["Up","Up right","Right","Down right","Down","Down left","Left","Up left"];
  const choices = {direct:"Direct only",detour:"Detour only",both:"Both",neither:"Neither"};
  const move = (p,d) => [p[0]+d[0],p[1]+d[1]];
  const xy = p => "(" + p.map(n => +n.toFixed(2)).join(", ") + ")";
  const inches = n => root.WHGameModels.roundInches(n).toFixed(2)+"″";

  function plot(board,focus,end,via,enemyTag,reveal,zoom) {
    const {friends,enemies,range} = board;
    const discs = (zoom ? [] : enemies).concat(friends,...[via,end].map(d => friends.map(m => ({pos:move(m.pos,d),r:m.r}))));
    const bounds = i => [Math.min(...discs.map(m => m.pos[i]-m.r))-1,Math.max(...discs.map(m => m.pos[i]+m.r))+1];
    const [l,r] = bounds(0), [t,b] = bounds(1);
    const k = Math.min(620/(r-l),410/(b-t),54);
    const x = n => 310+(n-(l+r)/2)*k, y = n => 205+(n-(t+b)/2)*k;
    const dot = ([a,b],radius,style) => '<circle class="'+style+'" cx="'+x(a)+'" cy="'+y(b)+'" r="'+radius*k+'"/>';
    const line = (a,b,style) => '<line class="'+style+'" x1="'+x(a[0])+'" y1="'+y(a[1])+
      '" x2="'+x(b[0])+'" y2="'+y(b[1])+'"/>';
    // Paint labels last so a path across another base cannot cross out its number.
    let labels = "";
    const badge = (m,enemy) => {
      const label = enemy ? enemyTag(m.unitId)+(m.r*k >= 18 ? "·"+m.n : "") : String(m.n);
      const size = Math.min(20,m.r*k*(enemy ? 2.3/label.length : 1.15));
      if (size >= 8) labels += '<text x="'+x(m.pos[0])+'" y="'+y(m.pos[1])+'" font-size="'+size+
        '" class="'+(m === focus ? "screen-picked" : "")+'">'+label+'</text>';
      return dot(m.pos,m.r,enemy ? "screen-enemy" : m === focus ? "screen-origin" : "screen-friend");
    };
    let svg = '<svg viewBox="0 0 620 410" aria-hidden="true" data-detour-board>';
    for (let a=0;a<=60;a++) svg += line([a,0],[a,44],"model-grid");
    for (let b=0;b<=44;b++) svg += line([0,b],[60,b],"model-grid");
    // Keep the scale local to the routes. Clip distant terrain naturally
    // and label the part of each footprint visible in this viewport.
    for (const t of board.terrain) {
      const rect = (pad,style) => '<rect class="'+style+'" x="'+x(t.x-pad)+'" y="'+y(t.y-pad)+
        '" width="'+(t.w+2*pad)*k+'" height="'+(t.h+2*pad)*k+'"/>';
      svg += rect(0,"detour-wall");
      if (reveal) svg += rect(focus.r,"detour-buffer");
      const left = Math.max(0,x(t.x)), top = Math.max(0,y(t.y));
      if (x(t.x+t.w)-left > 36 && y(t.y+t.h)-top > 24)
        svg += '<text x="'+(left+19)+'" y="'+(top+13)+'" font-size="16">T'+t.n+'</text>';
    }
    if (reveal) for (const m of enemies) svg += dot(m.pos,m.r+range+focus.r,"screen-zone");
    for (const m of friends) if (m !== focus)
      svg += dot(move(m.pos,end),m.r,"screen-end model-muted")+badge(m,false);
    for (const m of enemies) svg += badge(m,true);
    const turn = move(focus.pos,via), finish = move(focus.pos,end);
    svg += line(focus.pos,finish,"model-route") + line(focus.pos,turn,"screen-path") + line(turn,finish,"screen-path");
    svg += dot(turn,5/k,"screen-point") + dot(finish,focus.r,"screen-end") + badge(focus,false);
    if (reveal) for (const collision of [reveal.direct.obstacle,reveal.detour.obstacle]) {
      if (collision?.mover.id === focus.id) svg += dot(collision.point,6/k,"detour-stop");
    }
    return svg + labels + '</svg>';
  }

  function feedback(board,result,guess,enemyTag) {
    const {direct,detour,engaged} = result;
    const answer = direct.blocked ? (detour.blocked ? "neither" : "detour") : (detour.blocked ? "direct" : "both");
    function gap(g) {
      if (g < -1e-9) return "overlap";
      if (g <= 1e-9) return "contact";
      if (g < .005) return "&lt;0.01″";
      if (+g.toFixed(2) === board.range) return (g < board.range ? "&lt;" : "&gt;")+board.range+"″";
      return inches(g);
    }
    const row = (title,{closest:{mover,enemy,gap:g},hits}) =>
      '<li><span>'+title+' · '+(hits.length ? 'in range of '+hits.map(enemyTag).join(", ") : "clear")+
      '</span><span>Model '+mover.n+' to '+enemyTag(enemy.unitId)+' #'+enemy.n+'</span><strong>'+gap(g)+'</strong></li>';
    function terrainRow(label,route) {
      const stop = route.obstacle;
      return '<li><span>'+label+'</span><strong>'+(stop ?
        'Model '+stop.mover.n+' · T'+stop.terrain.n+' at '+inches(stop.distance) : 'Clear of terrain')+'</strong></li>';
    }
    return '<p data-detour-answer="'+answer+'"><strong>'+(answer === guess ? "Correct. " : "Recheck the paths. ")+
      choices[answer]+'.</strong> Direct '+inches(direct.length)+' · Detour '+inches(detour.length)+
      ' (+'+inches(detour.length-direct.length)+').</p>'+
      (engaged ? '<p>The unit starts in range. '+(board.game === "40k" ?
        "Check the Fall Back restrictions." : "Check the retreat requirements.")+'</p>' : '')+
      (board.terrain.length ? '<p>First terrain contact along each route</p><ul class="model-distances">'+
        terrainRow("Direct",direct)+terrainRow("Detour",detour)+'</ul>' : '')+
      (board.enemies.length ? '<p>Closest edge gaps across the formation</p><ul class="model-distances">'+row("Direct",direct)+
        row("To bend",detour.segments[0])+row("From bend",detour.segments[1])+'</ul>' : '')+
      '<p>Check the extra distance against each model’s allowance. Try bending the other way.</p>';
  }

  function mount(map,host,scene,snapshot,terrain) {
    map.replaceChildren();
    host.replaceChildren();
    const hasTerrain = Array.isArray(terrain) && terrain.length > 0;
    if (scene.reason && !hasTerrain) { host.textContent = scene.reason; return; }
    const api = root.WHGameDetour, own = scene.own || snapshot, foes = scene.foes || [];
    const enemyTag = id => "E"+(foes.findIndex(u => u.unitId === id)+1);
    const q = key => host.querySelector("[data-detour-"+key+"]");
    host.innerHTML = (!foes.length ? "<p>No opposing formation at this step. Practise terrain clearance alone.</p>" : "") +
      (hasTerrain ? '<label>Check routes against<select data-detour-mode>'+
      (foes.length ? '<option value="screens">Enemy screens</option>' : '')+
      '<option value="terrain">Terrain only</option>'+
      (foes.length ? '<option value="both">Terrain and enemy screens</option>' : '')+
      '</select></label>' : '')+
      '<p data-detour-assumption hidden>Assume every recorded footprint blocks movement. The export omits terrain types. '+
      'The VTT expands each rectangle by the base radius, including square corners. Touching counts.</p>'+
      '<fieldset><legend>Enemy units to check</legend><div class="model-buttons" data-detour-foes></div></fieldset>'+
      '<div class="route-pickers"><label>Direction<select data-detour-dir></select></label>'+
      '<label>Direct line<select data-detour-length></select></label>'+
      '<label>Bend at halfway<select data-detour-bend></select></label></div>'+
      '<p class="model-source">Shift every base together to the same destination, keeping the formation fixed. '+
      '<span data-detour-range>'+(own.game === "40k" ? "40K engagement range · 2″." : "AoS combat range · 3″.")+
      ' Measure edge to edge.</span></p>'+
      '<div data-detour-quiz></div><div data-detour-result role="status"></div>'+
      '<p class="model-source" data-detour-limits></p>';
    const checks = foes.map(foe => {
      const board = root.WHGameScreen.pair(scene,foe.unitId);
      const near = !board || board.reason ? Infinity :
        Math.min(...board.friends.flatMap(m => board.enemies.map(e =>
          Math.hypot(m.pos[0]-e.pos[0],m.pos[1]-e.pos[1])-m.r-e.r)));
      const label = host.ownerDocument.createElement("label");
      label.innerHTML = '<input type="checkbox" data-detour-foe>';
      const input = label.firstChild;
      input.value = foe.unitId;
      label.append(enemyTag(foe.unitId)+" · "+foe.unitName+(near === Infinity ? " (unresolved)" : ""));
      q("foes").append(label);
      return {input,near};
    });
    const nearest = checks.filter(c => Number.isFinite(c.near)).sort((a,b) => a.near-b.near);
    for (const {input} of (nearest.length ? nearest : checks).slice(0,2)) input.checked = true;
    const option = (name,value,text) => q(name).add(new root.Option(text,value));
    directions.forEach((text,i) => option("dir",i,text));
    for (let i=1;i<=12;i++) option("length",i,i+"″");
    for (let i=-12;i<=12;i++) if (i) option("bend",i,Math.abs(i)+"″ "+(i < 0 ? "left" : "right")+" of travel");
    q("length").value="6";
    q("dir").value=own.side === "A" ? "4" : "0";
    q("bend").value="3";

    function trial() {
      const mode = q("mode")?.value || "screens", walls = mode !== "screens", screens = mode !== "terrain";
      q("foes").closest("fieldset").hidden = q("range").hidden = !screens;
      q("assumption").hidden = !walls;
      q("limits").textContent = "Hypothetical routes. " + (screens ? "Only selected enemies count. " : "Enemy screens excluded. ") +
        (walls ? "Check heights and terrain exceptions. " : "Terrain excluded. ") +
        "Check other units, movement limits and legal actions separately.";
      const ids = screens ? checks.filter(c => c.input.checked).map(c => c.input.value) : [];
      const quiz = q("quiz"), board = api.prepare({own,foes},ids,walls ? terrain : null);
      q("result").replaceChildren();
      map.replaceChildren();
      if (board.reason) { quiz.textContent = board.reason; return; }
      const {end,via} = api.offsets(+q("dir").value,+q("length").value,+q("bend").value);
      const result = api.compare(board,end,via);
      if (result.reason) { quiz.textContent = result.reason; return; }
      const positions = (m,label) => '<li><span>'+label+'</span><span>'+xy(m.pos)+'</span><span>'+m.mm+' mm</span></li>';
      map.innerHTML = '<div data-detour-plot></div><div data-detour-trace><label>Trace<select data-detour-model></select></label>'+
        '<button type="button" data-detour-zoom aria-pressed="false">Zoom</button></div>'+
        '<p class="model-source">1″ grid · Dashed line for direct, solid for detour. Dashed circles mark the finish.</p>'+
        '<details><summary>Starting positions and diameters</summary><p>Centres in inches from upper left, rounded for display. '+
        'Add '+xy(via)+' at the bend and '+xy(end)+' at the finish, each from the start.</p><ul class="model-distances">'+
        board.friends.map(m => positions(m,"Model "+m.n)).join("")+
        board.enemies.map(m => positions(m,enemyTag(m.unitId)+" #"+m.n)).join("")+'</ul></details>';
      if (walls) {
        const key = map.querySelector("ul");
        for (const t of board.terrain) {
          const item = host.ownerDocument.createElement("li");
          item.textContent = "T"+t.n+" · "+t.name+" · upper left "+xy([t.x,t.y])+" · "+inches(t.w)+" × "+inches(t.h);
          key.append(item);
        }
      }
      const select = map.querySelector("[data-detour-model]");
      for (const m of board.friends) select.add(new root.Option("Model "+m.n,m.id));
      let revealed = false;
      const zoom = map.querySelector("[data-detour-zoom]");
      function draw() {
        const focus = board.friends.find(m => m.id === select.value);
        const close = zoom.getAttribute("aria-pressed") === "true";
        map.querySelector("[data-detour-plot]").innerHTML = plot(board,focus,end,via,enemyTag,revealed && result,close)+
          (walls ? '<p class="model-source">T = terrain. All footprints count, including those outside the view.'+
            (revealed ? ' Dashed boxes show the traced base’s margin. Dots mark its first contacts.' : '')+'</p>' : '')+
          (close && screens ? '<p class="model-source">Selected enemies outside this close-up still count.</p>' : '')+
          (revealed && screens ? '<p class="model-source">Shading shows where this model’s centre would be in enemy range.</p>' : '');
      }
      zoom.onclick = () => {
        zoom.setAttribute("aria-pressed",String(zoom.getAttribute("aria-pressed") !== "true"));
        draw();
      };
      select.onchange = draw;
      draw();
      quiz.innerHTML = '<fieldset><legend>Which routes keep every base clear of '+
        (mode === "both" ? 'terrain and selected enemies’ range' : walls ? 'terrain' : 'enemy range')+' from start to finish?</legend>'+
        '<div class="model-buttons">'+Object.entries(choices).map(([id,label]) =>
          '<label><input type="radio" name="detour-guess" data-detour-guess value="'+id+'">'+label+'</label>').join("")+
        '</div></fieldset><button type="button" data-detour-reveal disabled>Reveal paths</button>';
      const button = q("reveal");
      const guess = () => quiz.querySelector("[data-detour-guess]:checked")?.value;
      quiz.onchange = () => { button.disabled = !guess(); };
      button.onclick = () => {
        if (revealed) { trial(); q("guess").focus({preventScroll:true}); return; }
        if (!guess()) return;
        revealed = true;
        quiz.querySelector("fieldset").disabled = true;
        button.removeAttribute("data-detour-reveal");
        button.setAttribute("data-detour-reset","");
        button.textContent = "Try again";
        q("result").innerHTML = feedback(board,result,guess(),enemyTag);
        const stop = result.direct.obstacle || result.detour.obstacle;
        const trace = stop || (result.direct.screened ? result.direct : result.detour).closest;
        if (trace) select.value = trace.mover.id;
        if (walls && result.direct.blocked && result.detour.blocked) {
          const alt = api.alternative(board,+q("dir").value,+q("length").value);
          if (alt) {
            const tryBend = host.ownerDocument.createElement("button");
            tryBend.type = "button";
            tryBend.dataset.detourAlternative = "";
            tryBend.textContent = "Try "+Math.abs(alt.bend)+"″ "+(alt.bend < 0 ? "left" : "right")+" · "+inches(alt.length)+" total";
            tryBend.onclick = () => { q("bend").value = alt.bend; trial(); q("bend").focus(); };
            q("result").append(tryBend);
          } else {
            q("result").insertAdjacentHTML("beforeend","<p>No clear route found among the 24 halfway bends tested. Try another destination.</p>");
          }
        }
        draw();
      };
    }
    for (const control of host.querySelectorAll("select,input")) control.onchange = trial;
    trial();
  }
  root.WHGameDetourView = {mount};
})(typeof globalThis !== "undefined" ? globalThis : this);
