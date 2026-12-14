/* Opponent portfolio (R5, WC-041). Four distinct opposing plans per system,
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
        punishes: "Deploying in reach of a turn-one charge and lacking a screen.", practise: ["Counterplay", "Timing", "Measuring"]}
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
        punishes: "Leaving back objectives unguarded and moving everything forward.", practise: ["Deployment", "Banish", "Priority"]}
    ]
  };
  const list = game => (PLANS[game] || []).map(p => ({...p, note: NOTE}));
  const byId = id => Object.values(PLANS).flat().find(p => p.id === id) || null;
  // A pseudo-army in the shape learning.js loadArmy expects.
  const asArmy = (p, game) => ({game, faction: p.faction, name: p.plan + " (practice opponent)", versions: [{v: 1, text: p.list, detachments: p.detachment || ""}]});
  const lines = p => p.list.split("\n").map(s => s.trim()).filter(Boolean);
  const unitName = s => s.replace(/^\d+\s+/, "").trim();
  const api = {PLANS, NOTE, list, byId, asArmy, lines, unitName};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHPortfolio = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
