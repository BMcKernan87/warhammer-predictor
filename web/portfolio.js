/* Opponent portfolio (R5, WC-041). Eight distinct opposing plans per system (four from R5, four more in phase 2 R3),
 * each with a representative practice list built from datasheet names in the
 * rules bundle. These are practice opponents, not tournament lists: points are
 * not checked and the lists are not claimed to be strong. The goals and replies
 * describe how the plan usually tries to win, as coaching judgment. */
(function (root) {
  "use strict";
  const NOTE = "Representative practice list from datasheet names in the loaded rules. Points not checked; not a tournament list.";
  const PLANS = {
    "40k": [
      {id: "p40-gunline", plan: "Ranged attrition", faction: "T’au Empire", detachment: "Kauyon",
        list: "Commander Farsight\n3 Crisis Sunforge Battlesuits\nCommander In Coldstar Battlesuit\n3 Crisis Sunforge Battlesuits\nKroot Trail Shaper\n5 Kroot Hounds\n5 Kroot Hounds\n10 Pathfinder Team\nRiptide Battlesuit\nRiptide Battlesuit\nBroadside Battlesuits\n5 Stealth Battlesuits\n5 Stealth Battlesuits",
        goals: ["Trade efficiently from range and stay out of your charge reach", "Score with cheap screening units while the big guns shoot", "Win the late rounds once your damage dealers are gone"],
        replies: ["Shoots your best delivery unit before it can reach", "Screens with cheap units so your charges hit chaff", "Holds back on turn one and strikes when you are exposed"],
        punishes: "Walking across open ground and spreading out without cover.", practise: ["Delivery", "Measuring", "Reserves"]},
      {id: "p40-elite", plan: "Durable elite centre", faction: "Adeptus Custodes", detachment: "Lions of the Emperor",
        list: "Trajann Valoris\n3 Allarus Custodians\nCaladius Grav-Tank\nCaladius Grav-Tank\nContemptor-Galatus Dreadnought\nContemptor-Galatus Dreadnought\nTelemon Heavy Dreadnought\n5 Prosecutor Squad\n5 Witchseeker Squad",
        goals: ["Hold the centre with units you struggle to remove", "Win each fight it picks and pull you into bad trades", "Score steadily without many units on the board"],
        replies: ["Charges your scorers off markers", "Absorbs your shooting and counter-charges", "Uses few, tough units so your kill-based scoring stays low"],
        punishes: "Feeding units piecemeal into its centre and leaving markers to fight it.", practise: ["Scoring", "Roles", "Precision"]},
      {id: "p40-horde", plan: "Bodies and actions", faction: "Astra Militarum", detachment: "Combined Arms",
        list: "Cadian Castellan\nCommissar\n10 Cadian Shock Troops\n10 Cadian Shock Troops\n10 Cadian Shock Troops\n10 Kasrkin\nLeman Russ Battle Tank\nLeman Russ Battle Tank\nRogal Dorn Battle Tank\nChimera\nChimera\nScout Sentinels\nScout Sentinels\nCadian Heavy Weapons Squad",
        goals: ["Spread across the table and score actions and markers", "Trade cheap infantry for your time", "Grind your elite units with tank firepower"],
        replies: ["Puts bodies on every marker so you cannot take them all", "Uses cheap units to block your charges and moves", "Completes actions on the far side of the table"],
        punishes: "Chasing kills while it scores, and forgetting the far markers.", practise: ["Denial", "Endgame", "Battle-shock"]},
      {id: "p40-rush", plan: "Fast melee pressure", faction: "World Eaters", detachment: "Berzerker Warband",
        list: "Angron\nLord on Juggernaut\nMaster of Executions\n8 Khorne Berzerkers\n8 Khorne Berzerkers\nChaos Rhino\nChaos Rhino\n3 Eightbound\n10 Jakhals\n10 Jakhals\nForgefiend",
        goals: ["Reach your lines early and force fights on its terms", "Pin your scorers in combat", "Win before your firepower thins it out"],
        replies: ["Charges out of transports in round one or two", "Screens its own approach with cheap Jakhals", "Throws a big threat early to pull your army apart"],
        punishes: "Deploying in reach of a turn-one charge and lacking a screen.", practise: ["Counterplay", "Timing", "Measuring"]},
      {id: "p40-monsters", plan: "Big monsters and synapse", faction: "Tyranids", detachment: "Invasion Fleet",
        list: "Hive Tyrant\nNeurotyrant\n2 Carnifexes\n2 Carnifexes\nExocrine\nTyrannofex\nScreamer-killer\n10 Termagants\n10 Termagants\n3 Zoanthropes",
        goals: ["Walk a few huge threats at you and force answers you cannot all give", "Keep cheap gaunts on markers behind the monsters", "Win the damage race in the middle of the board"],
        replies: ["Pushes several monsters at once so one always gets through", "Blocks your anti-tank with gaunts in front", "Trades a monster for your best unit and keeps scoring"],
        punishes: "Spreading anti-tank across many targets and finishing none.", practise: ["Precision", "Roles", "Scoring"]},
      {id: "p40-reserves", plan: "Reserves and deep strike", faction: "Grey Knights", detachment: "Warpbane Task Force",
        list: "Grand Master\nBrother-captain\nBrotherhood Librarian\n5 Strike Squad\n5 Strike Squad\n5 Interceptor Squad\n5 Brotherhood Terminator Squad\n5 Brotherhood Terminator Squad\n5 Paladin Squad\nNemesis Dreadknight",
        goals: ["Keep most of the army off the table until it can strike where you are thin", "Teleport onto open markers and score actions late", "Make every gap in your screen count"],
        replies: ["Arrives 9″ from your screen and charges what it exposed", "Drops onto a back marker you left empty", "Holds units back until you commit"],
        punishes: "Leaving gaps in your screen and empty markers in your half.", practise: ["Reserves", "Measuring", "Denial"]},
      {id: "p40-skirmish", plan: "Hit-and-run skirmish", faction: "Aeldari", detachment: "Windrider Host",
        list: "Autarch Skyrunner\nFarseer Skyrunner\nWarlock Skyrunners\n3 Windriders\n3 Windriders\n3 Windriders\n5 Shining Spears\n5 Shining Spears\n10 Rangers\nWave Serpent\nFire Prism",
        goals: ["Strike from range, then move out of reach", "Take markers you cannot reach in time", "Pick off isolated units one at a time"],
        replies: ["Shoots and moves behind cover before you can answer", "Steals a far marker late in the round", "Charges a weak unit and retreats next turn"],
        punishes: "Chasing fast units into the open and leaving markers to do it.", practise: ["Endgame", "Timing", "Scoring"]},
      {id: "p40-knights", plan: "A few huge models", faction: "Imperial Knights", detachment: "Questoris Companions",
        list: "Canis Rex\nKnight Paladin\nKnight Errant\nKnight Gallant\nArmiger Warglaive\nArmiger Warglaive\nArmiger Helverin",
        goals: ["Out-trade you with huge, durable models", "Hold markers with high Objective Control on a few bodies", "Make your anti-infantry weapons useless"],
        replies: ["Walks through your screens to the marker", "Kills a unit each turn and dares you to answer", "Uses Armigers to take secondaries while the big Knights fight"],
        punishes: "Bringing too little anti-tank and failing to focus it on one Knight.", practise: ["Precision", "Battle-shock", "Resources"]}
    ],
    aos: [
      {id: "pA-elite", plan: "Durable elite holders", faction: "Stormcast Eternals", detachment: "",
        list: "Lord-Celestant on Dracoth\nKnight-Arcanum\n10 Liberators\n5 Vindictors\n5 Vindictors\n3 Annihilators\n5 Prosecutors\n3 Stormstrike Palladors\n5 Judicators with Skybolt Bows",
        goals: ["Stand on objectives with units that are hard to shift", "Trade only when it has the better fight", "Score steadily and deny your battle tactics"],
        replies: ["Out-holds you on objectives with high Control and saves", "Strikes back hard at units that charge its anchors", "Drops units in late to contest your markers"],
        punishes: "Charging its anchors with units that cannot finish the job.", practise: ["Scoring", "Damage", "Trading"]},
      {id: "pA-ranged", plan: "Ranged firepower", faction: "Kharadron Overlords", detachment: "",
        list: "Arkanaut Admiral\nAether-Khemist\nArkanaut Ironclad\nArkanaut Frigate\n10 Arkanaut Company\n10 Arkanaut Company\n6 Skywardens\n6 Grundstok Thunderers\nGrundstok Gunhauler",
        goals: ["Remove your key units before they reach combat", "Move by sky-ship and pick its fights", "Hold the back and contest late"],
        replies: ["Shoots your fastest threat first", "Flies away from your charge", "Uses screens to keep your units out of reach"],
        punishes: "Approaching in the open and leaving heroes exposed.", practise: ["Deployment", "Movement", "Priority"]},
      {id: "pA-horde", plan: "Hordes and attrition", faction: "Gloomspite Gitz", detachment: "",
        list: "Skragrott, the Loonking\nLoonboss\nFungoid Cave-Shaman\n20 Moonclan Stabbas\n20 Moonclan Stabbas\n20 Moonclan Shootas\n10 Squig Hoppers\n3 Rockgut Troggoths\n3 Rockgut Troggoths\nMangler Squigs",
        goals: ["Flood objectives with Control and cheap bodies", "Wear your elite units down over several rounds", "Use surprise damage at the right moment"],
        replies: ["Out-numbers you on markers", "Ties your heavy hitters up with chaff", "Hits a weakened unit with a fast, hard unit"],
        punishes: "Over-committing into chaff while it scores elsewhere.", practise: ["Roles", "Commands", "Magic"]},
      {id: "pA-skirmish", plan: "Mobile skirmish", faction: "Sylvaneth", detachment: "",
        list: "Spirit of Durthu\nBranchwych\nWarsong Revenant\n10 Dryads\n10 Dryads\n5 Tree-Revenants\n5 Spite-Revenants\n3 Kurnoth Hunters with Greatswords\n3 Kurnoth Hunters with Greatbows\nSpiterider Lancers",
        goals: ["Appear where you are weak and take undefended objectives", "Avoid your strongest units", "Score battle tactics with small, fast units"],
        replies: ["Moves around your army to steal a marker", "Strikes the rear after you commit forward", "Uses magic to protect its key pieces"],
        punishes: "Leaving back objectives unguarded and moving everything forward.", practise: ["Deployment", "Banish", "Priority"]},
      {id: "pA-monsters", plan: "Monster mash", faction: "Sons of Behemat", detachment: "",
        list: "King Brodd\nGatebreaker Mega-Gargant\nWarstomper Mega-Gargant\nKraken-eater Mega-Gargant\nMancrusher Gargant\nMancrusher Gargant",
        goals: ["Win objectives with a few huge models", "Trample screens and stomp chaff off markers", "Win every fight it chooses"],
        replies: ["Walks over your screen and takes the marker", "Kills a whole unit per turn", "Dares you to commit everything into one Gargant"],
        punishes: "Spreading damage over several Gargants and killing none.", practise: ["Damage", "Scoring", "Trading"]},
      {id: "pA-magic", plan: "Magic and manifestations", faction: "Disciples of Tzeentch", detachment: "",
        list: "Lord of Change\nMagister on Disc of Tzeentch\nGaunt Summoner\nTzaangor Shaman\n10 Pink Horrors\n10 Pink Horrors\n10 Kairic Acolytes\n3 Flamers of Tzeentch\n3 Screamers of Tzeentch",
        goals: ["Win through spells, summons and manifestations", "Keep cheap daemons on markers", "Strip your buffs and wound you from range"],
        replies: ["Casts a key spell before your hero can act", "Summons onto a marker you left open", "Hits your heroes with mortal damage"],
        punishes: "Ignoring Banish and unbinding, and leaving heroes exposed.", practise: ["Magic", "Banish", "Priority"]},
      {id: "pA-rush", plan: "Fast melee pressure", faction: "Blades of Khorne", detachment: "",
        list: "Bloodthirster of Insensate Rage\nMighty Lord of Khorne\nBloodsecrator\nSlaughterpriest\n10 Blood Warriors\n20 Bloodreavers\n5 Wrathmongers\n5 Flesh Hounds\n3 Mighty Skullcrushers",
        goals: ["Charge early and keep charging", "Fight in your half before you are set up", "Turn every kill into more damage"],
        replies: ["Charges your screen and piles into the unit behind it", "Uses a double turn to hit twice before you answer", "Puts fast Flesh Hounds onto a back marker"],
        punishes: "Deploying in reach and having no screen for a double turn.", practise: ["Deployment", "Priority", "Movement"]},
      {id: "pA-ethereal", plan: "Ethereal and reserves", faction: "Nighthaunt", detachment: "",
        list: "Knight of Shrouds on Ethereal Steed\nGuardian of Souls\nSpirit Torment\n20 Chainrasps\n10 Grimghast Reapers\n5 Bladegheist Revenants\n6 Hexwraiths\n3 Spirit Hosts\nBlack Coach",
        goals: ["Move through terrain and units to strike from odd angles", "Bring units back and keep markers crowded", "Wear you down where your damage is weakest"],
        replies: ["Flies over your screen to hit a hero", "Returns slain models to keep a marker", "Appears in your rear after you commit forward"],
        punishes: "Relying on high Rend against ward saves and leaving back markers empty.", practise: ["Roles", "Commands", "Damage"]}
    ]
  };
  const list = game => (PLANS[game] || []).map(p => ({...p, note: NOTE}));
  const byId = id => Object.values(PLANS).flat().find(p => p.id === id) || null;
  // A pseudo-army in the shape learning.js loadArmy expects.
  const asArmy = (p, game) => ({game, faction: p.faction, name: p.plan + " (practice opponent)", versions: [{v: 1, text: p.list, detachments: p.detachment || ""}]});
  const label = o => o.name + " v" + o.v + " · " + o.faction + (o.detachments ? " · " + o.detachments : "");
  const savedArmy = o => ({game: o.game, faction: o.faction, name: o.name, versions: [{v: o.v, text: o.text, detachments: o.detachments}]});
  const lines = p => p.list.split("\n").map(s => s.trim()).filter(Boolean);
  const unitName = s => s.replace(/^\d+\s+/, "").trim();
  const api = {PLANS, NOTE, list, byId, asArmy, label, savedArmy, lines, unitName};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHPortfolio = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
