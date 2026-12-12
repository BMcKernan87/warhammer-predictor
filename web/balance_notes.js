/* December 2026 40K balance update: changes REPORTED in a dataslate and points review video, for the factions
 * in a matchup. The page's datasheets, points and detachments come from an older Wahapedia export, so these
 * notes tell Pip (and the reader) what has probably changed until a newer export is compiled. Factions whose
 * compiled data already includes the update (see inData) get no reported notes.
 * Our own summary of a machine transcript: not the official wording. Points values are deliberately left out
 * (directions only), and every note is tagged [Unverified]. Core changes confirmed by Warhammer Community
 * previews are in ground.js CORE_RULES_40K, not here. No player names.
 */
(function(root){
  "use strict";
  const VERSION="balance-notes.2026-12";
  const SOURCE="Reported in a December 2026 dataslate and points review video (Art of War 40k, YouTube; machine transcript read 2026-12-10). Our own summary, not the official wording; points values left out.";
  const CORE=[
    "Strategic Commander: every faction now has characters with this ability; while your Warlord is such a model (and alive) you gain an extra CP each battle round. It replaces most older datasheet CP rules; a few named characters (and some Ynnari and Creations of Bile Warlords) reportedly lack it.",
    "Tactical Leader: a new ability on some characters: once per battle round, a core stratagem used on that unit costs 1 CP less. It replaces most older 'one free stratagem' rules.",
    "Weapons and rules that ignore Ballistic Skill or hit modifiers still get around the cover from Stealth (Stealth works by worsening BS), while plain Ignores Cover no longer does.",
    "Fire-and-fade style moves after shooting no longer let a unit embark in a transport (wording made consistent across factions).",
    "Mission deck: map layouts were redone; about 30 of 45 layouts reportedly have six objectives and larger ruins split into more terrain pieces. Disruption's layouts changed and reviewers rate it the weakest Force Disposition."];
  const SM="Space Marines";
  const F={
    "Adeptus Custodes":["Points: the most-played dreadnought and character builds slightly up; infantry (Custodian Guard, Blade Champions and others) cheaper. Few rules changes."],
    "Adeptus Mechanicus":["Points: the most-played units slightly up, less-played Skitarii units cheaper; reviewers call it mild."],
    [SM]:["Points: rises on the most-played pieces (Terminators and their wargear, Impulsors and their wargear, Eliminators with las fusils, Chaplain on Bike, Company Heroes, Outriders, several characters); a few infantry units cheaper. Reviewers expect Space Marines to go from dominant to one of several top armies.",
      "Medusa's Wrath (Iron Hands): the Methodical Brutality stratagem was weakened. Phobos Shadow Force was not changed."],
    "Black Templars":["Their own units stay the same or get cheaper; shared Space Marine units take the general rises."],
    "Blood Angels":["Angelic Inheritors detachment rule now covers all Adeptus Astartes characters, not only Blood Angels ones.","Points: Baal Predator and Sanguinary Guard up; most other Blood Angels units and characters cheaper."],
    "Dark Angels":["The Lion: the 3+ invulnerable save is now once per game (until the end of a phase) and the built-in Feel No Pain is gone; cheaper.","Darkflight Pursuit and Ironstorm Spearhead can no longer be taken together.","Points: Ravenwing Command Squads up with a heavier repeat tax; Terminators up."],
    "Space Wolves":["Points: Thunderwolf Cavalry, Wulfen and Wolf Guard Terminators up; the mounted storm-shield combination was removed."],
    "Deathwatch":["Deathwatch Support allows only one Kill Team unit; Terminator wargear now costs points."],
    "Chaos Daemons":["Greater Daemons have Strategic Commander; Kairos gains Tactical Leader.","Stealth from the Daemon Prince aura and Shadow Legion only works against shooters more than 12\" away.","The Cavalcade turn-one Rapid Ingress stratagem works again at 2 CP.","Points: broad cuts (Bloodletters, Bloodthirsters, Plaguebearers, Plague Drones, Lords of Change and more)."],
    "Chaos Knights":["Large rework: Titanic Knights and War Dog characters gain Strategic Commander.","Moving through terrain: a roll of 1 now inflicts D3 mortal wounds instead of battle-shock (same for Imperial Knights).","Dread table: duplicates re-rolled, rolled in battle rounds 1, 2 and 4; Despair makes characters force battle-shock tests; Delirium deals D3 mortal wounds when an enemy within 9\" fails a battle-shock test; Darkness Stealth only beyond 12\".","Several detachments reworked (War Dog lances, Hunting Wolfpack, Traitoris Lance with all dread abilities active) and many melee profiles gained attacks."],
    "Imperial Knights":["Strategic Commander on the big Knights, melee attack increases and the terrain change (a 1 inflicts D3 mortal wounds instead of battle-shock), as for Chaos Knights. Points: two Knights slightly up."],
    "Death Guard":["Daemon Prince's free-stratagem rule now only for itself (Tactical Leader); Lords of Contagion revive wording fixed.","Points: heavy rises on Plaguecasters, Mortarion, Typhus, Poxwalkers, Plague Marines, Blight-haulers and enhancements; reviewers call it harsh."],
    "Emperor's Children":["Points only: small cuts (winged Daemon Prince, Fulgrim, Heldrake, Noise Marines, Infractors); Rhinos up."],
    "Grey Knights":["Gain CP through Strategic Commander; Grand Master gets Tactical Leader.","Points: several units cheaper (Librarian, Paladins, big squads)."],
    "Imperial Agents":["Strategic Commander and Tactical Leader added; most Assassins and several units cheaper."],
    "Leagues of Votann":["Two little-used detachments (Hearthfire Arsenal and Persecution Prospect) reworked; fire-and-fade no longer allows embarking."],
    "Necrons":["Many Overlords, the Silent King and named characters gain Strategic Commander.","Reanimation Protocols now happen in the Command phase, before primary scoring is checked.","Canoptek Court: the reactive-move stratagem no longer triggers Wraith Form.","Points: no rises; Immortals and Warriors cheaper, so reviewers expect more Immortal-heavy lists."],
    "Orks":["Grot Shields FAQs: it works as written (lethal and sustained hits apply normally).","Fire-and-fade stratagem no longer allows embarking.","Points: Battlewagon packages, Kill Rigs, Tankbustas, Gretchin, Killa Kans and Meks up; melee units (Breaka Boyz, Nobz, Kommandos, Stormboyz, Squighogs, Morkanaut) cheaper. Reviewers see Orks as one of the winners."],
    "T'au Empire":["Auxiliary Cadre reworked; Strategic Commander on commanders.","Reviewers expect the Stealth change to hurt T'au; weapons that ignore BS modifiers gain value.","Points: small changes (Riptide and Ethereal cheaper)."],
    "Thousand Sons":["Daemon Prince gives shrouded Stealth beyond 12\"; Defiler gains a reactive shooting rule.","Psychic attacks re-roll wound rolls of 1 (the +1 to wound combination is gone); Hexwarp Thrallband now 2 DP.","Points: broad cuts (Magnus, Rubricae, Scarab Occult Terminators, Infernal Masters)."],
    "Tyranids":["Carnifex melee WS3+ and an upgrade for +1 BS; heavy venom cannon reworked (no Blast, harder hitting); Broodlord damage up; Genestealers Strength 6.","A 2 CP -1 Damage stratagem for a Monster replaces the old monster stratagem; Venomthrope cover aura only beyond 12\"; the Swarmlord gets Tactical Leader; Unending Swarm now 1 DP."],
    "World Eaters":["Strategic Commander gives this CP-hungry army CP generation.","Points: small rises (Angron, Berzerkers, Forgefiend); Heldrake cheaper."],
    "Adepta Sororitas":["Strategic Commander on Canonesses and named characters; Junith gains Tactical Leader.","Points: many rises (Castigators, Morvenn Vahl and Paragons, Dominions, Repentia, Rhinos); Celestine cheaper."],
    "Aeldari":["Strategic Commander on Autarchs, Eldrad and Yriel; Autarchs and Eldrad can refund CP. Ynnari leaders lack it, so Ynnari armies miss the extra CP.","Harlequins can ride in Wave Serpents; Incubi Strength 5.","Points: broad cuts (Harlequin Troupes, Skyweavers, Fire Prisms, Night Spinners, Hemlock and others)."],
    "Astra Militarum":["Units no longer lose orders when battle-shocked; Strategic Commander on cheap characters; Drill Commander grants an extra order.","The single-DP detachments can designate an enemy so the army ignores its cover; Recon Element Stealth only beyond 12\"; Grizzled Company disposition changed from Priority Assets to Take and Hold.","Points: Cadian and Catachan squads, Hellhounds and Rogal Dorns cheaper; Yarrick up."],
    "Chaos Space Marines":["Many characters gain Strategic Commander; Abaddon and Chaos Lords Tactical Leader; combi-weapons Strength 5.","Renegade Raiders, Huron's Marauders and Creations of Bile now 2 DP; Warpstrike Champions gains Purge the Foe.","Points: many small cuts on small units (bikers, Legionaries, Possessed, Raptors, Havocs, Obliterators, Warp Talons, Chosen); Rhinos and 10-model Terminators up."],
    "Drukhari":["Start the game with two Pain tokens and gain more each Command phase, when units die and when enemies fail battle-shock.","Reaper's Wager now 2 DP; +1 Strength on the charge in the Kabalite and Wych detachments; a Succubus enhancement grants Scouts.","Points: small cuts across Archons, Kabalites and others."],
    "Genestealer Cults":["Aberrants +1 attack and Lance; Purestrain Genestealers Strength 6; Patriarch damage up; Primus grants re-roll hits; Benefictus is now Support.","Cult Ambush costs less for big squads and can return units in round 1.","Points: rises on the improved units; reviewers see a clear buff overall."]};
  const ALIAS={"Ultramarines":SM,"Imperial Fists":SM,"Iron Hands":SM,"Raven Guard":SM,"Salamanders":SM,"White Scars":SM,"Crimson Fists":SM,
    "Agents of the Imperium":"Imperial Agents","Tau Empire":"T'au Empire"};
  const CHAPTERS=["Black Templars","Blood Angels","Dark Angels","Space Wolves","Deathwatch"];
  const key=s=>String(s||"").toLowerCase().replace(/[’']/g,"'").replace(/[^a-z']/g,"");
  /* Notes for one faction: its own, plus the general Space Marine ones for chapters. */
  function forFaction(f){
    if(!f)return [];
    const hit=Object.keys(F).find(k=>key(k)===key(f))||Object.keys(ALIAS).filter(k=>key(k)===key(f)).map(k=>ALIAS[k])[0];
    if(!hit)return [];
    const out=F[hit].map(t=>({faction:hit,text:t}));
    if(CHAPTERS.includes(hit))out.push(...F[SM].map(t=>({faction:SM,text:t})));
    if(hit===SM&&key(f)!==key(SM)&&key(f)==="ironhands")out.sort((a,b)=>/Iron Hands/.test(b.text)-/Iron Hands/.test(a.text));
    return out;
  }
  /* Is the December update already in the page's compiled data for this faction? Yes when the 40K rules export is
   * dated on or after the update and the faction (or, for a chapter, Space Marines) is not listed in
   * rules/index.json 40k.not_yet_on_wahapedia. */
  const UPDATE_DATE="2026-12-09";
  function inData(f,idx){
    const s=idx&&idx["40k"];
    if(!f||!s||String(s.last_update||"")<UPDATE_DATE)return false;
    const hit=Object.keys(F).find(k=>key(k)===key(f))||Object.keys(ALIAS).filter(k=>key(k)===key(f)).map(k=>ALIAS[k])[0]||f;
    const fam=CHAPTERS.includes(hit)||key(f)==="ironhands"?SM:hit;
    const not=(s.not_yet_on_wahapedia||[]).map(x=>key(String(x).replace(/\s*\(.*\)\s*$/,"")));
    return !not.includes(key(fam));
  }
  const exportDate=idx=>String((idx&&idx["40k"]&&idx["40k"].last_update)||"").slice(0,10);
  function promptBlock(fa,fb,idx){
    const fs=[...new Set([fa,fb].filter(Boolean))];
    if(fs.length&&fs.every(f=>inData(f,idx)))return "DECEMBER 2026 BALANCE UPDATE: the datasheets, points, detachments and stratagems above already include it (Wahapedia export "+exportDate(idx)+"); use them. Still not in the page's data, reported only (tag [Unverified]): "+CORE[CORE.length-1];
    const L=["DECEMBER 2026 BALANCE UPDATE, REPORTED CHANGES NOT YET IN THE DATASHEETS ABOVE ("+SOURCE+" Tag anything you use from here [Unverified]; never state a points value from memory; when a reported change could decide a call, say the datasheet above may be out of date.)","Core and missions:",...CORE.map(t=>"- "+t)];
    for(const f of fs){
      if(inData(f,idx)){L.push(f+":","- already in the datasheets above (Wahapedia export "+exportDate(idx)+"); use them, not reports");continue;}
      const n=forFaction(f);L.push(f+":",...(n.length?n.map(x=>"- "+x.text):["- nothing reported for this faction"]));}
    return L.join("\n");
  }
  const ESC=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  function html(fa,fb,esc=ESC,idx){
    const fs=[...new Set([fa,fb].filter(Boolean))];if(!fs.length)return "";
    if(fs.every(f=>inData(f,idx)))return `<p class="src balnotes">December 2026 balance update: included in this page's data for ${fs.map(esc).join(" and ")} (Wahapedia export ${esc(exportDate(idx))}). Mission changes are not in the data yet.</p>`;
    const li=a=>`<ul class="plan">${a.map(t=>`<li>${esc(t)}</li>`).join("")}</ul>`;
    return `<details class="balnotes"><summary><b>December update: reported changes</b> <span class="gtag t-unverified">Unverified</span> <span class="src">not yet in this page's datasheets</span></summary>`+
      fs.map(f=>{if(inData(f,idx))return `<p style="margin:8px 0 2px"><b>${esc(f)}</b></p><p class="src">Already in this page's data (Wahapedia export ${esc(exportDate(idx))}).</p>`;const n=forFaction(f);return `<p style="margin:8px 0 2px"><b>${esc(f)}</b></p>`+(n.length?li(n.map(x=>(x.faction!==f&&x.faction===SM?"(all Space Marines) ":"")+x.text)):`<p class="src">Nothing reported for this faction.</p>`);}).join("")+
      `<p style="margin:8px 0 2px"><b>Core rules and missions</b></p>${li(CORE)}<p class="src">${esc(SOURCE)} Pip uses these as unverified notes until a newer rules export is compiled.</p></details>`;
  }
  const api={VERSION,SOURCE,CORE,FACTIONS:F,forFaction,inData,promptBlock,html};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHBalanceNotes=api;
})(typeof window!=="undefined"?window:globalThis);
