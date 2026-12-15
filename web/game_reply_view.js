/* One revealed opponent and one hypothetical translation. Both views keep
 * the same camera so the player can compare positions before committing. */
(function (root) {
  "use strict";
  const directions = ["Up","Up right","Right","Down right","Down","Down left","Left","Up left"];
  const choices = {hold:"Hold",move:"Move",tie:"Same chance"};
  let serial = 0;

  function plot(check,active,reveal) {
    const {hold,move,enemies} = check, current = check[active], other = active === "hold" ? move : hold;
    const discs = [...hold.friends,...move.friends,...enemies];
    const bounds = i => [Math.min(...discs.map(m => m.pos[i]-m.r))-1,Math.max(...discs.map(m => m.pos[i]+m.r))+1];
    const [l,r] = bounds(0), [t,b] = bounds(1);
    const k = Math.min(620/(r-l),410/(b-t),54);
    const x = n => 310+(n-(l+r)/2)*k, y = n => 205+(n-(t+b)/2)*k;
    const circle = (m,style) => '<circle class="'+style+'" cx="'+x(m.pos[0])+'" cy="'+y(m.pos[1])+'" r="'+m.r*k+'"/>';
    let svg = '<svg viewBox="0 0 620 410" aria-hidden="true" data-reply-board>';
    for (let i=0;i<=60;i++) svg += '<path class="model-grid" d="M'+x(i)+' '+y(0)+'V'+y(44)+'"/>';
    for (let i=0;i<=44;i++) svg += '<path class="model-grid" d="M'+x(0)+' '+y(i)+'H'+x(60)+'"/>';
    for (const m of other.friends) svg += circle(m,"screen-end model-muted");
    if (reveal) {
      const {mover,enemy} = current;
      svg += '<line class="screen-gap" x1="'+x(mover.pos[0])+'" y1="'+y(mover.pos[1])+
        '" x2="'+x(enemy.pos[0])+'" y2="'+y(enemy.pos[1])+'"/>';
    }
    for (const m of [...current.friends,...enemies]) {
      const enemy = enemies.includes(m), label = (enemy ? "E" : "")+m.n;
      const size = Math.min(20,m.r*k*Math.min(1.1,1.8/label.length));
      svg += circle(m,enemy ? "screen-enemy" : "screen-friend");
      if (size >= 8) svg += '<text x="'+x(m.pos[0])+'" y="'+y(m.pos[1])+'" font-size="'+size+'">'+label+'</text>';
    }
    return svg+'</svg>';
  }

  function feedback(check,guess) {
    const {hold,move,answer} = check;
    // Keep a 6.004″ gap from looking like an exact 6″ next to a 7+ roll.
    const gap = trial => {
      const rounded = trial.gap.toFixed(2);
      return (trial.need > Math.ceil(+rounded-(check.game === "aos" ? .5 : 0)) ? "&gt;" : "")+rounded;
    };
    const row = (trial,label) => '<li><span><strong>'+label+'</strong> · Model '+trial.mover.n+
      ' to E'+trial.enemy.n+' · '+gap(trial)+'″</span><span>'+
      (trial.ways ? trial.need+'+' : 'Beyond 2D6')+' · '+trial.ways+'/36 ('+(trial.ways/36*100).toFixed(1)+'%)</span></li>';
    const cue = answer !== "tie" ? "The extra space cuts out "+Math.abs(hold.ways-move.ways)+" of 36 dice pairs." :
      hold.ways ? "Both gaps need the same roll." : "Neither gap is in reach on two dice.";
    return '<p data-reply-answer="'+answer+'"><strong>'+(guess === answer ? "Correct" : "Recheck")+
      ' · '+choices[answer]+'.</strong> '+cue+'</p><ul class="model-distances">'+row(hold,"Hold")+row(move,"Move")+
      '</ul><p class="model-source">The dotted line joins the closest bases in each view. Compare unrounded gaps before counting dice pairs.</p>';
  }

  function mount(map,host,scene) {
    map.replaceChildren();
    host.replaceChildren();
    if (!["40k","aos"].includes(scene?.own?.game) || !scene.foes?.length || scene.reason) {
      host.textContent = scene?.reason || "Choose a step with two opposing units.";
      return;
    }
    const q = name => host.querySelector("[data-reply-"+name+"]");
    const add = (name,value,label) => {
      const option = host.ownerDocument.createElement("option");
      option.value = value;
      option.textContent = label;
      q(name).append(option);
    };
    const rule = scene.own.game === "40k" ? "40K · Roll first. A target must be within 12″ and the roll must cover the full gap." :
      "AoS · No target declaration. Measure to within ½″ of your unit, assuming visibility.";
    host.innerHTML = '<label>Enemy charging unit<select data-reply-foe></select></label>'+
      '<div class="route-pickers"><label>Direction<select data-reply-dir></select></label>'+
      '<label>Distance<select data-reply-length></select></label></div>'+
      '<p>'+rule+'</p><p class="model-source">Shift your whole unit or hold. Compare plain 2D6 from this fixed enemy position. '+
      'No prior enemy move, modifiers or rerolls. Check terrain, screens, paths, movement limits, eligibility and charge legality separately.</p>'+
      '<div data-reply-quiz></div><div data-reply-result role="status"></div>';
    scene.foes.forEach((u,i) => add("foe",u.unitId,(i+1)+" · "+u.unitName));
    directions.forEach((name,i) => add("dir",i,name));
    for (let i=1;i<=12;i++) add("length",i,i+"″");
    q("dir").value = scene.own.side === "A" ? "4" : "0";
    q("length").value = "3";

    function start() {
      const check = root.WHGameReply.compare(scene,q("foe").value,+q("dir").value,+q("length").value);
      const quiz = q("quiz"), result = q("result");
      map.replaceChildren();
      quiz.replaceChildren();
      result.replaceChildren();
      if (!check || check.reason) {
        result.textContent = check?.reason || "Unresolved. Check both formations at this step.";
        return;
      }
      let active = "hold", revealed = false;
      const item = (m,tag) => '<li><span>'+tag+m.n+'</span><span>('+m.pos.map(n => n.toFixed(2)).join(", ")+
        ')</span><span>'+m.mm+' mm</span></li>';
      map.innerHTML = '<div data-reply-plot></div><div class="model-buttons" role="group" aria-label="Solid bases">'+
        '<button type="button" data-reply-show="hold">Show hold</button><button type="button" data-reply-show="move">Show move</button></div>'+
        '<p class="model-source">1″ grid · E = enemy · Dashed circles show the other position.</p>'+
        '<details><summary>Positions and base diameters</summary><p>Centres in inches from the upper left, rounded for display.</p>'+
        '<ul class="model-distances">'+check.hold.friends.map(m => item(m,"Hold ")).join("")+
        check.move.friends.map(m => item(m,"Move ")).join("")+check.enemies.map(m => item(m,"E")).join("")+'</ul></details>';
      const views = map.querySelectorAll("[data-reply-show]");
      function draw() {
        for (const button of views) button.setAttribute("aria-pressed",String(button.dataset.replyShow === active));
        map.firstElementChild.innerHTML = plot(check,active,revealed);
      }
      for (const button of views) button.onclick = () => { active = button.dataset.replyShow; draw(); };
      draw();
      const name = "reply-guess-"+(++serial);
      quiz.innerHTML = '<fieldset><legend>Which position gives the enemy a lower chance of rolling far enough?</legend>'+
        '<div class="model-buttons">'+Object.entries(choices).map(([value,label]) =>
          '<label><input type="radio" name="'+name+'" data-reply-guess value="'+value+'">'+label+'</label>').join("")+
        '</div></fieldset><button type="button" data-reply-reveal disabled>Reveal odds</button>';
      const button = q("reveal"), guess = () => quiz.querySelector("[data-reply-guess]:checked")?.value;
      quiz.onchange = () => { button.disabled = !guess(); };
      button.onclick = () => {
        if (revealed) { start(); q("guess").focus({preventScroll:true}); return; }
        if (!guess()) return;
        revealed = true;
        quiz.querySelector("fieldset").disabled = true;
        button.removeAttribute("data-reply-reveal");
        button.setAttribute("data-reply-reset","");
        button.textContent = "Try again";
        draw();
        result.innerHTML = feedback(check,guess());
      };
    }
    q("foe").onchange = q("dir").onchange = q("length").onchange = start;
    start();
  }
  root.WHGameReplyView = {mount};
})(typeof globalThis !== "undefined" ? globalThis : this);
