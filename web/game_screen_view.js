/* Interactive straight-line spacing exercise for one recorded opponent. */
(function (root) {
  "use strict";
  const directions = ["Up","Up right","Right","Down right","Down","Down left","Left","Up left"];
  const endpoint = (m,direction,inches) => {
    const angle = direction*Math.PI/4;
    return [m.pos[0]+Math.sin(angle)*inches,m.pos[1]-Math.cos(angle)*inches];
  };
  function plot(board, mover, end, result) {
    const {friends,enemies,range} = board;
    const discs = [...friends,...enemies,{pos:end,r:mover.r}];
    const bounds = i => [Math.min(...discs.map(m => m.pos[i]-m.r))-1,
      Math.max(...discs.map(m => m.pos[i]+m.r))+1];
    const [left,right] = bounds(0), [top,bottom] = bounds(1);
    const k = Math.min(620/(right-left),410/(bottom-top),54);
    const x = n => 310+(n-(left+right)/2)*k, y = n => 205+(n-(top+bottom)/2)*k;
    const dot = ([a,b],r,style) => '<circle class="'+style+'" cx="'+x(a)+'" cy="'+y(b)+'" r="'+r+'"/>';
    const line = (a,b,style) => '<line class="'+style+'" x1="'+x(a[0])+'" y1="'+y(a[1])+
      '" x2="'+x(b[0])+'" y2="'+y(b[1])+'"/>';
    const badge = (m,enemy) => {
      const r=m.r*k, size=Math.min(20,r*(enemy ? .87 : 1.1));
      return dot(m.pos,r,enemy ? "screen-enemy" : m === mover ? "screen-origin" : "screen-friend") +
        (size >= 8 ? '<text x="'+x(m.pos[0])+'" y="'+y(m.pos[1])+'" font-size="'+size+
          '" class="'+(m === mover ? "screen-picked" : "")+'">'+(enemy ? "E" : "")+m.n+'</text>' : "");
    };
    let svg = '<svg viewBox="0 0 620 410" aria-hidden="true" data-screen-board>';
    for (let a=0;a<=60;a++) svg += line([a,0],[a,44],"model-grid");
    for (let b=0;b<=44;b++) svg += line([0,b],[60,b],"model-grid");
    if (result) for (const e of enemies) svg += dot(e.pos,(e.r+range+mover.r)*k,"screen-zone");
    svg += line(mover.pos,end,"screen-path")+dot(end,mover.r*k,"screen-end");
    if (result) {
      const {point,enemy} = result.path;
      svg += line(point,enemy.pos,"screen-gap")+dot(point,5,"screen-point");
    }
    for (const m of friends) svg += badge(m,false);
    for (const e of enemies) svg += badge(e,true);
    return svg+'</svg>';
  }

  function feedback(board,result,guess,travel,dir,length) {
    const {engaged,screened,startsInside,endsInside,start,path,finish} = result;
    const gap = ({gap:g}) => {
      if (g < -1e-9) return "overlap";
      if (g <= 1e-9) return "contact";
      if (g < .005) return "&lt;0.01″";
      if (+g.toFixed(2) === board.range) return (g < board.range ? "&lt;" : "&gt;")+board.range+"″";
      return g.toFixed(2)+"″";
    };
    const pair = p => "Model "+p.mover.n+" and E"+p.enemy.n;
    const verdict = (pick,actual) => (pick === (actual ? "yes" : "no") ? "Correct. " : "Recheck. ");
    const cue = startsInside ? "The path starts in range. Leaving it does not clear the whole line." :
      endsInside ? "The trial ends in range." : screened ? "Both ends are clear, but the base enters range partway through." :
        "The whole line stays outside this opponent’s range.";
    let html = '<p data-screen-start="'+engaged+'"><strong>'+verdict(guess,engaged)+
      (engaged ? "The units start in range." : "The units start apart.")+'</strong> '+pair(start)+' · '+gap(start)+'.</p>'+
      '<p data-screen-path="'+screened+'"><strong>'+verdict(travel,screened)+cue+'</strong></p>'+
      '<p>Closest on the line · '+pair(path)+' · '+gap(path)+'<br>At the end · E'+finish.enemy.n+' · '+gap(finish)+'</p>';
    if (engaged) html += '<p>'+ (board.game === "40k" ?
      "Check Fall Back restrictions for the entire unit, even if this model is clear." :
      "Check retreat requirements for this unit before planning a normal move.")+'</p>';
    if (!startsInside) {
      for (const turn of [1,7,2,6,3,5,4]) {
        const d = (dir+turn)%8, m = path.mover;
        const alt = root.WHGameScreen.measure(board,m.id,endpoint(m,d,length));
        if (!alt || alt.reason || alt.screened === screened) continue;
        html += '<p>Same '+length+'″ '+directions[d].toLowerCase()+' · '+
          (alt.screened ? 'enters range' : 'stays outside range')+' near E'+alt.path.enemy.n+' ('+gap(alt.path)+').</p>'+
          '<button type="button" data-screen-alternative="'+d+'">Show '+directions[d].toLowerCase()+'</button>';
        break;
      }
    }
    return html;
  }

  function mount(map,host,scene,selectedId) {
    const api = root.WHGameScreen;
    map.replaceChildren();
    host.replaceChildren();
    if (scene.reason) { host.textContent = scene.reason; return; }
    const aos = scene.own.game === "aos";
    const question = (name,title) => '<fieldset><legend>'+title+'</legend><div class="model-buttons">'+
      ["yes","no"].map(v => '<label><input type="radio" name="screen-'+name+'" value="'+v+'" data-screen-'+name+'>'+
        (v === "yes" ? "Yes" : "No")+'</label>').join("")+'</div></fieldset>';
    host.innerHTML = '<label>Opponent<select data-screen-foe></select></label>'+
      '<div class="screen-options"><label>Model<select data-screen-model></select></label>'+
      '<label>Direction<select data-screen-dir></select></label><label>Length<select data-screen-length></select></label></div>'+
      '<p class="model-source">Hypothetical straight line. '+(aos ? "AoS combat range · 3″." : "40K engagement range · 2″.")+
      ' Measure edge to edge against this opponent only. Length is a practice input.</p>'+
      '<div data-screen-quiz></div><div data-screen-result role="status"></div>'+
      '<p class="model-source">This trial ignores other units, friendly bases and coherency. It cannot establish a legal move.</p>';
    const q = key => host.querySelector("[data-screen-"+key+"]");
    const add = (name,value,label) => {
      const option = host.ownerDocument.createElement("option");
      option.value=value;
      option.textContent=label;
      q(name).append(option);
    };
    scene.foes.forEach((u,i) => add("foe",u.unitId,(i+1)+" · "+u.unitName));
    scene.own.models.forEach((m,i) => { if (m.hp) add("model",m.id,String(i+1)); });
    q("model").value=selectedId;
    directions.forEach((value,i) => add("dir",i,value));
    for (let i=1;i<=12;i++) add("length",i,i+"″");
    q("length").value="6";
    q("dir").value=scene.own.side === "A" ? "4" : "0";

    function trial() {
      const board = api.pair(scene,q("foe").value), quiz = q("quiz");
      q("result").replaceChildren();
      map.replaceChildren();
      if (!board || board.reason) {
        quiz.textContent = board?.reason || "Unresolved. Check the source formations.";
        return;
      }
      const mover = board.friends.find(m => m.id === q("model").value);
      const length = Number(q("length").value), dir = Number(q("dir").value);
      const end = endpoint(mover,dir,length);
      const result = api.measure(board,mover.id,end);
      const key = (m,prefix) => '<li><span>'+prefix+m.n+'</span><span>('+
        m.pos.map(n => n.toFixed(2)).join(', ')+')</span><span>'+m.mm+' mm</span></li>';
      const positions = '<details><summary>Base positions and diameters</summary>'+
        '<p>Centres in inches from the upper left, rounded for display.</p><ul class="model-distances">'+
        board.friends.map(m => key(m,"Model ")).join("")+board.enemies.map(m => key(m,"E")).join("")+
        '</ul></details>';
      function paint(show) {
        map.innerHTML = plot(board,mover,end,show ? result : null)+
          '<p>Model '+mover.n+' · '+length+'″ '+directions[dir].toLowerCase()+' · E = enemy</p>'+
          '<p class="model-source">1″ grid · Dashed circle = trial end.'+
          (show ? ' Shaded circles show where the moving centre would be in range. The dotted line marks its closest approach.' : '')+'</p>'+positions;
      }
      paint(false);
      if (!result || result.reason) { quiz.textContent = result?.reason || "Unresolved trial."; return; }
      quiz.innerHTML = question("unit","Do any opposing bases start in range of each other?")+
        question("line","Is this model in range anywhere on its line, including the start?")+
        '<button type="button" data-screen-reveal disabled>Reveal screen</button>';
      const pick = name => quiz.querySelector("[data-screen-"+name+"]:checked")?.value;
      const button=q("reveal");
      quiz.onchange = () => { button.disabled = !(pick("unit") && pick("line")); };
      button.onclick = () => {
        if (button.hasAttribute("data-screen-reset")) {
          trial();
          q("unit").focus({preventScroll:true});
          return;
        }
        if (!pick("unit") || !pick("line")) return;
        for (const field of quiz.querySelectorAll("fieldset")) field.disabled = true;
        paint(true);
        q("result").innerHTML = feedback(board,result,pick("unit"),pick("line"),dir,length);
        button.removeAttribute("data-screen-reveal");
        button.setAttribute("data-screen-reset","");
        button.textContent="Try again";
        const alternate = q("alternative");
        if (alternate) alternate.onclick = () => {
          q("dir").value=alternate.dataset.screenAlternative;
          trial();
          q("dir").focus();
        };
      };
    }
    for (const select of host.querySelectorAll("select")) select.onchange=trial;
    trial();
  }
  root.WHGameScreenView = {mount};
})(typeof globalThis !== "undefined" ? globalThis : this);
