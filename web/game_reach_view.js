/* Objective reach. A single mount owns its prediction and all trial stops. */
(function (root) {
  "use strict";
  const point = p => "(" + p.map(n => +n.toFixed(2)).join(", ") + ")";
  const inches = n => n > 0 && n < .005 ? "<0.01″" : root.WHGameModels.roundInches(n)+"″";
  const label = stop => stop.distance ? inches(stop.distance) : "Hold";

  function plot(trial,stop) {
    const {objective,before,radius,markerRadius,terrain,centre} = trial;
    // The same viewport includes all possible stops and the full marker ring.
    const extents = [...before.rows,{pos:objective.pos,r:radius+markerRadius}];
    for (const m of before.rows)
      extents.push({pos:m.pos.map((v,i) => v+objective.pos[i]-centre[i]),r:m.r});
    const bounds = i => [Math.min(...extents.map(m => m.pos[i]-m.r))-1,Math.max(...extents.map(m => m.pos[i]+m.r))+1];
    const [l,r] = bounds(0), [t,b] = bounds(1);
    const k = Math.min(600/(r-l),480/(b-t));
    const x = n => 300+(n-(l+r)/2)*k, y = n => 240+(n-(t+b)/2)*k;
    const circle = (p,size,style) => '<circle class="'+style+'" cx="'+x(p[0])+'" cy="'+y(p[1])+'" r="'+size*k+'"/>';
    let svg = '<svg data-reach-board viewBox="0 0 600 480" aria-hidden="true">';
    for (let i=0;i<=60;i++) svg += '<path class="model-grid" d="M'+x(i)+' '+y(0)+'V'+y(44)+'"/>';
    for (let i=0;i<=44;i++) svg += '<path class="model-grid" d="M'+x(0)+' '+y(i)+'H'+x(60)+'"/>';
    for (const w of terrain) {
      svg += '<rect class="detour-wall" x="'+x(w.x)+'" y="'+y(w.y)+'" width="'+w.w*k+'" height="'+w.h*k+'"/>';
      const a = Math.max(0,x(w.x)), z = Math.max(0,y(w.y));
      if (x(w.x+w.w)-a > 36 && y(w.y+w.h)-z > 24)
        svg += '<text x="'+(a+18)+'" y="'+(z+12)+'" font-size="16">T'+w.n+'</text>';
    }
    if (stop?.distance) for (const [i,m] of before.rows.entries()) {
      const end = stop.rows[i].pos;
      svg += circle(m.pos,m.r,"screen-end model-muted")+
        '<path class="screen-path model-muted" d="M'+x(m.pos[0])+' '+y(m.pos[1])+'L'+x(end[0])+' '+y(end[1])+'"/>';
    }
    if (stop) svg += circle(objective.pos,radius+markerRadius,"model-range");
    let badges = "";
    for (const m of (stop || before).rows) {
      const size = Math.min(22,m.r*k*1.12);
      svg += circle(m.pos,m.r,stop && !m.inRange ? "screen-friend model-muted" : "screen-friend");
      if (size >= 8) badges += '<text x="'+x(m.pos[0])+'" y="'+y(m.pos[1])+'" font-size="'+size+
        '" stroke="var(--panel)" stroke-width="3" paint-order="stroke">'+m.n+'</text>';
    }
    return svg+'<g fill-opacity="0">'+circle(objective.pos,markerRadius,"model-marker")+'</g>'+
      circle(objective.pos,.09,"model-marker-centre")+badges+'</svg>';
  }

  function mount(map,host,snapshot,objectiveId,terrain = []) {
    map.replaceChildren();
    if (!snapshot?.objectives?.length) { host.textContent = "This exercise needs a recorded marker."; return; }
    const q = key => host.querySelector("[data-reach-"+key+"]");
    const add = (key,value,text) => {
      const option = host.ownerDocument.createElement("option");
      option.value = value;
      option.textContent = text;
      q(key).append(option);
    };
    host.innerHTML = '<label>Objective<select data-reach-objective></select></label>'+
      '<label>Trial movement allowance<select data-reach-budget></select></label>'+
      '<p>Hold or slide all bases towards the marker in a straight line. Test every ½″ up to the allowance. '+
      'End early if their average position reaches the marker centre, including that exact stop.</p>'+
      '<p class="model-source">'+(snapshot.version === 2 ? 'Only impassable rectangles block, including contact. ' :
      terrain?.length ? 'Assume every terrain rectangle blocks, including contact. ' : 'No recorded terrain. ')+
      'Keep bases on the board. Ignore other units, height and abilities. Check actual movement rules separately.</p>'+
      '<div data-reach-quiz></div><div data-reach-result><div data-reach-summary role="status"></div>'+
      '<div data-reach-options></div></div>';
    for (const o of snapshot.objectives) add("objective",o.id,o.name);
    if (snapshot.objectives.some(o => o.id === objectiveId)) q("objective").value = objectiveId;
    for (let n=.5;n<=24;n+=.5) add("budget",n,n+"″");
    q("budget").value = "6";

    function start() {
      const trial = root.WHGameReach.compare(snapshot,q("objective").value,+q("budget").value,terrain);
      const quiz = q("quiz"), result = q("options");
      q("summary").replaceChildren();
      result.replaceChildren();
      map.replaceChildren();
      if (trial.reason) { quiz.textContent = trial.reason; return; }
      const {before,best,objective,blocked,stops} = trial;
      const row = (name,pos,size) => '<li><span>'+name+'</span><span>'+point(pos)+'</span><span>'+size+'</span></li>';
      map.innerHTML = '<div data-reach-plot>'+plot(trial)+'</div><p class="model-source" data-reach-caption>'+
        'Starting bases and gold marker · Each square is 1″.</p><details><summary>Starting positions and sizes</summary>'+
        '<p>Inches from upper left. Centres for discs, top left for rectangles. Rounded for display.</p>'+
        '<ul class="model-distances">'+row("Marker",objective.pos,"40 mm")+
        before.rows.map(m => row("Model "+m.n,m.pos,m.mm+" mm")).join("")+
        trial.terrain.map(t => row("T"+t.n,[t.x,t.y],point([t.w,t.h]))).join("")+'</ul></details>';
      quiz.innerHTML = '<fieldset><legend>At best, how many bases finish within 3″ of the marker edge?</legend>'+
        '<label>Your count<select data-reach-guess><option value="">Choose a count</option></select></label></fieldset>'+
        '<button type="button" data-reach-reveal disabled>Reveal best stop</button>';
      for (let n=0;n<=before.rows.length;n++) add("guess",n,n);
      const button = q("reveal"), guess = q("guess");
      guess.onchange = () => { button.disabled = guess.value === ""; };
      button.onclick = () => {
        if (button.hasAttribute("data-reach-reset")) {
          start();
          q("guess").focus({preventScroll:true});
          return;
        }
        if (guess.value === "") return;
        guess.disabled = true;
        button.removeAttribute("data-reach-reveal");
        button.setAttribute("data-reach-reset","");
        button.textContent = "Try again";
        const obstruction = blocked ? '<p>Stopped before '+inches(blocked.distance)+'. Model '+blocked.model+
          (blocked.terrain ? ' meets T'+blocked.terrain+' on that path.' : ' would cross the board edge.')+'</p>' : '';
        q("summary").innerHTML = '<p data-reach-count="'+best.count+'"><strong>'+(+guess.value === best.count ? 'Correct. ' : 'Recheck. ')+
          best.count+' of '+best.rows.length+' in range.</strong> '+(best.distance ?
            'Holding gives '+before.count+'. The shortest tested move for '+best.count+' is '+label(best)+'.' :
            'Holding already gives the highest count.')+'</p>';
        result.innerHTML = obstruction+
          '<label>Compare tested stops<select data-reach-stop></select></label><p data-reach-detail role="status"></p>'+
          '<p>Coverage alone cannot establish control. '+(snapshot.game === "40k" ?
            'Check marker activity, each model’s OC and Battle-shock.' :
            'Check battleplan timing, objective assignment, previous control and each unit’s Control.')+'</p>';
        for (const [i,stop] of stops.entries()) add("stop",i,label(stop)+" · "+stop.count+" in range");
        const picker = q("stop");
        picker.value = stops.indexOf(best);
        function draw() {
          const stop = stops[+picker.value];
          map.querySelector("[data-reach-plot]").innerHTML = plot(trial,stop);
          map.querySelector("[data-reach-caption]").textContent = label(stop)+
            " · The gold ring shows range."+(stop.distance ? " Dashed bases show where each model started." : "");
          const badges = stop.rows.filter(m => m.inRange).map(m => "#"+m.n);
          q("detail").textContent = badges.length ? "In range · "+badges.join(", ") : "No bases in range.";
        }
        picker.onchange = draw;
        draw();
      };
    }
    q("objective").onchange = q("budget").onchange = start;
    start();
  }
  root.WHGameReachView = {mount};
})(typeof globalThis !== "undefined" ? globalThis : this);
