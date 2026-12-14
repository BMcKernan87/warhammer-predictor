/* Two-unit objective pressure. All predictions and omissions are temporary. */
(function (root) {
  "use strict";
  function plot(check,show,omitted) {
    const {own,foe,objective,markerRadius,radius} = check;
    // Include the full measuring ring before reveal so the scale stays fixed.
    const discs = [...own.rows,...foe.rows,{pos:objective.pos,r:markerRadius+radius}];
    const bounds = i => [Math.min(...discs.map(m => m.pos[i]-m.r))-1,
      Math.max(...discs.map(m => m.pos[i]+m.r))+1];
    const [l,r] = bounds(0), [t,b] = bounds(1);
    const k = Math.min(620/(r-l),410/(b-t));
    const x = n => 310+(n-(l+r)/2)*k, y = n => 205+(n-(t+b)/2)*k;
    const circle = (p,size,style) => '<circle class="'+style+'" cx="'+x(p[0])+'" cy="'+y(p[1])+'" r="'+size*k+'"/>';
    let svg = '<svg viewBox="0 0 620 410" aria-hidden="true" data-pressure-board>';
    for (let i=0;i<=60;i++) svg += '<path class="model-grid" d="M'+x(i)+' '+y(0)+'V'+y(44)+'"/>';
    for (let i=0;i<=44;i++) svg += '<path class="model-grid" d="M'+x(0)+' '+y(i)+'H'+x(60)+'"/>';

    for (const unit of [own,foe]) {
      const enemy = unit === foe;
      for (const m of unit.rows) {
        const size = Math.min(20,m.r*k*(enemy ? .84 : 1.1));
        svg += '<g class="'+(m === omitted ? 'formation-omitted' : show && !m.inRange ? 'model-muted' : '')+'">'+
          circle(m.pos,m.r,enemy ? "screen-enemy" : "screen-friend")+
          (size >= 8 ? '<text x="'+x(m.pos[0])+'" y="'+y(m.pos[1])+'" font-size="'+size+'">'+
            (enemy ? "E" : "")+m.n+'</text>' : "")+'</g>';
      }
    }
    // A base may sit directly on the marker.
    svg += '<g fill-opacity="0">'+circle(objective.pos,markerRadius,"model-marker")+'</g>'+
      circle(objective.pos,.09,"model-marker-centre");
    return svg+(show ? circle(objective.pos,markerRadius+radius,"model-range") : "")+'</svg>';
  }

  function mount(map,host,scene,objectiveId) {
    map.replaceChildren();
    host.replaceChildren();
    if (scene.reason) { host.textContent = scene.reason; return; }
    const q = key => host.querySelector("[data-pressure-"+key+"]");
    const add = (name,value,label) => {
      const option = host.ownerDocument.createElement("option");
      option.value=value;
      option.textContent=label;
      q(name).append(option);
    };
    host.innerHTML = '<label>Opponent<select data-pressure-foe></select></label>'+
      '<label>Objective<select data-pressure-objective></select></label>'+
      '<p class="model-source">Measure to the edge of the 40 mm marker, even if inactive. Count only these two units.</p>'+
      '<div data-pressure-quiz></div><div data-pressure-result role="status"></div>';
    scene.foes.forEach((u,i) => add("foe",u.unitId,(i+1)+" · "+u.unitName));
    scene.own.objectives.forEach((o,i) => add("objective",o.id,(i+1)+" · "+o.name));
    if (scene.own.objectives.some(o => o.id === objectiveId)) q("objective").value=objectiveId;

    function start() {
      const check = root.WHGamePressure.compare(scene,q("foe").value,q("objective").value);
      const quiz = q("quiz"), result = q("result");
      map.replaceChildren();
      result.replaceChildren();
      if (!check || check.reason) {
        quiz.textContent = check?.reason || "Unresolved. Check both formations and the marker.";
        return;
      }
      const {own,foe,objective} = check;
      const point = p => "("+p.map(n => n.toFixed(2)).join(", ")+")";
      const badge = row => (own.rows.includes(row) ? "Model " : "E")+row.n;
      const key = row => '<li><span>'+badge(row)+'</span><span>'+point(row.pos)+'</span><span>'+row.mm+' mm</span></li>';
      map.innerHTML = '<div data-pressure-plot></div><p class="model-source">1″ grid · E = enemy · Dot = marker centre</p>'+
        '<details><summary>Positions and base diameters</summary><p>Centres in inches from the upper left, rounded for display. Marker '+
        point(objective.pos)+'.</p><ul class="model-distances">'+[...own.rows,...foe.rows].map(key).join("")+'</ul></details>';
      const draw = (show,omitted) => { map.firstElementChild.innerHTML = plot(check,show,omitted); };
      draw(false);
      quiz.innerHTML = '<fieldset><legend>How many living bases are within 3″?</legend><div class="route-pickers">'+
        '<label>Selected unit<select data-pressure-own></select></label><label>Enemy<select data-pressure-enemy></select></label>'+
        '</div></fieldset><button type="button" data-pressure-reveal disabled>Reveal counts</button>';
      for (const [name,unit] of [["own",own],["enemy",foe]]) {
        add(name,"","Choose");
        for (let n=0;n<=unit.rows.length;n++) add(name,n,n);
      }
      const button = q("reveal"), picked = () => q("own").value && q("enemy").value;
      quiz.onchange = () => { button.disabled = !picked(); };
      button.onclick = () => {
        if (button.hasAttribute("data-pressure-reset")) {
          start();
          q("own").focus({preventScroll:true});
          return;
        }
        if (!picked()) return;
        quiz.querySelector("fieldset").disabled = true;
        button.removeAttribute("data-pressure-reveal");
        button.setAttribute("data-pressure-reset","");
        button.textContent = "Try again";
        draw(true);
        const answer = (unit,name,label) => '<p>'+label+' · '+unit.count+' of '+unit.rows.length+
          (+q(name).value === unit.count ? ' ✓ Correct' : ' · Recheck')+'</p>';
        const presence = own.count && foe.count ? "Both units have bases in range." :
          own.count ? "Only the selected unit has bases in range." :
          foe.count ? "Only the enemy has bases in range." : "Neither unit has bases in range.";
        const gap = row => !row.inRange && +row.gap.toFixed(2) === 3 ? "&gt;3″" : row.gap.toFixed(2)+"″";
        const item = row => '<li><span>'+badge(row)+'</span><span>'+gap(row)+'</span><strong>'+
          (row.inRange ? "In range" : "Outside")+'</strong></li>';
        result.innerHTML = '<p><strong>'+presence+'</strong></p>'+answer(own,"own","Selected")+answer(foe,"enemy","Enemy")+
          '<details><summary>Measured gaps</summary><ul class="model-distances">'+
          [...own.rows,...foe.rows].map(item).join("")+'</ul></details>'+
          '<label>Try losing the closest base<select data-pressure-loss></select></label>'+
          '<p data-pressure-trial role="status"></p><p class="model-source">Test each loss separately. The lowest number breaks a tie. '+
          'Check removal rules and coherency.</p><p>Base counts alone cannot establish control. '+
          (check.game === "40k" ? "Check the active marker, each model’s OC and Battle-shock at the scoring step." :
            "Check battleplan timing, objective assignments, previous control and each unit’s Control.")+'</p>';
        add("loss","","Recorded positions");
        add("loss","own","Selected · "+badge(own.nearest));
        add("loss","foe","Enemy · "+badge(foe.nearest));
        q("loss").onchange = () => {
          const pick = q("loss").value, unit = pick === "own" ? own : pick === "foe" ? foe : null;
          draw(true,unit?.nearest);
          q("trial").textContent = unit ? "Without "+badge(unit.nearest)+" · "+unit.count+" → "+unit.after+
            " in range for this unit. "+(unit.after ? "Another base remains in range." :
              unit.count ? "This was the only base in range." : "No base was in range to begin with.") : "";
        };
      };
    }
    q("foe").onchange = q("objective").onchange = start;
    start();
  }
  root.WHGamePressureView = {mount};
})(typeof globalThis !== "undefined" ? globalThis : this);
