// Made-up armies for the list creator tests (web/list_creator.js). Names and rules text are invented,
// shaped like the compiled rules files: 40K datasheets with leads/points, AoS warscrolls with regiment options.
const W40 = (name, abilities = "") => ({name, type: "Ranged", range: "24", A: "2", skill: "3", S: "4", AP: "0", D: "1", abilities});
const pts = (models, cost) => [{models: models + (models > 1 ? " models" : " model"), cost: String(cost)}];
const m40 = (name, inv = "") => [{name, M: '6"', T: "4", Sv: "3+", inv_sv: inv, W: "2", Ld: "6+", OC: "2"}];
const u40 = (name, keywords, cost, models, extra = {}) => ({name, keywords: [...keywords, "Testers"], models: m40(name), weapons: [W40("Rifle")], abilities: [], points: pts(models, cost), leads: [], ...extra});
const forty = {
  game: "40k", faction: "Testers", id: "TST",
  units: [
    u40("Cryptek Lord", ["Character", "Cryptek", "Infantry"], 80, 1, {leads: ["Bone Warriors"], abilities: [{name: "Phase Ward", type: "Datasheet", text: "While this model is leading a unit, models in that unit have a 4+ invulnerable save."}]}),
    u40("Bone Warriors", ["Battleline", "Infantry"], 100, 10, {weapons: [W40("Bone Rifle", "sustained hits 1")]}),
    u40("Gate Engine", ["Vehicle", "Gate"], 150, 1, {abilities: [{name: "Eternity Portal", type: "Datasheet", text: "In your Movement phase, one friendly Infantry unit can be set up within 6\" of this model."}]}),
    u40("Hunter Pack", ["Mounted", "Hunter", "Wild Hunt"], 90, 3, {weapons: [W40("Claws", "lethal hits")]}),
    u40("Iron Sentinels", ["Infantry", "Sentinel", "Wild Hunt"], 120, 5, {abilities: [{name: "Shield of Spite", type: "Datasheet", text: "Each time an attack targets this unit, subtract 1 from the Hit roll."}]}),
    u40("Grand Herald", ["Character", "Epic Hero", "Infantry", "Wild Hunt"], 100, 1, {abilities: [{name: "Herald's Call", type: "Datasheet", text: "Each time a friendly Hunter Pack unit within 6\" of this model makes an attack, add 1 to the Hit roll."}]}),
    u40("Scouts", ["Infantry"], 60, 5),
    u40("Old Fort", ["Fortification"], 50, 1),
    u40("Shared Rule", ["Infantry"], 70, 5, {abilities: [{name: "Reanimate", type: "Faction", text: "Each friendly Hunter Pack unit heals."}]})
  ],
  detachments: [{name: "Test Host", abilities: [{name: "Hunting Instinct", text: "Each time a friendly HUNTER unit makes an attack, an unmodified Hit roll of 5+ scores a Critical Hit."}]},
    {name: "Other Host", abilities: [{name: "Steady", text: "Add 1 to the Objective Control characteristic of friendly units."}]}],
  enhancements: [
    {name: "Murder Engine", detachment: "Test Host", cost: "15", text: "CRYPTEK model only. The bearer has the HUNTER keyword."},
    {name: "Portal Key", detachment: "Test Host", cost: "20", text: "When the bearer's unit is set up using a Gate Engine's Eternity Portal ability, add 1 to Hit rolls."}],
  stratagems: [
    {name: "Exclusion Test", detachment: "Test Host", cp: "1", text: "TARGET: One TESTERS INFANTRY unit from your army (excluding Iron Sentinels units).\nEFFECT: Re-roll Hit rolls of 1."},
    {name: "If Gate", detachment: "Test Host", cp: "1", text: "TARGET: One unit from your army.\nEFFECT: If your unit has the GATE keyword, re-roll Wound rolls."}]
};
const freq40 = {factions: {Testers: {lists: 100, units: {"Bone Warriors": 90, "Scouts": 80, "Gate Engine": 4}, pairs: {"Cryptek Lord": {"Bone Warriors": 5}}, leaderUses: {"Cryptek Lord": 50}}}};

const WA = (name, abilities = "") => ({name, type: "MELEE", range: "", A: "3", hit: "3+", wound: "3+", rend: "1", D: "1", abilities});
const ua = (name, keywords, cost, size, opts, extra = {}) => ({name, role: "", keywords: [...keywords, "TESTERS"], stats: {Move: '6"', Save: "4+", Control: "1", Health: "2", Ward: "", UnitSize: String(size), Cost: String(cost)}, regiment_options: opts, notes: "", weapons: [WA("Blade")], abilities: [], ...extra});
const aos = {
  game: "aos", faction: "Testers", id: "TSA",
  units: [
    ua("Blood Lord", ["HERO", "INFANTRY", "VAMPIRE"], 150, 1, "Any %000000001Infantry%, 0-1 %000000002Cavalry%"),
    ua("Grave King", ["HERO", "WARMASTER", "UNIQUE", "INFANTRY"], 200, 1, "Any %000000003Testers%", {abilities: [{name: "King's Call", phase: "Hero Phase", type: "Special", text: "Declare: Pick a friendly Night Knights unit wholly within 12\" of this unit to be the target. Effect: Add 1 to charge rolls for the target."}]}),
    ua("Night Knights", ["CAVALRY", "VAMPIRE"], 200, 5, "Cavalry", {weapons: [WA("Lance", "Crit (Mortal)")]}),
    ua("Grave Archers", ["INFANTRY"], 100, 10, "Infantry"),
    ua("Bat Swarm", ["BEAST", "FLY"], 90, 3, "Beast"),
    {...ua("Wandering Band", ["INFANTRY"], 150, 5, ""), role: "Regiment of Renown"},
    {...ua("Grave Wall", ["FACTION TERRAIN"], 0, 1, ""), role: "Faction Terrain"}
  ],
  faction_rules: [
    {name: "Thirst", kind: "Battle Formations", group: "Night Riders", text: "Effect: Attacks made by friendly CAVALRY units score critical hits on unmodified hit rolls of 5+."},
    {name: "Steady", kind: "Battle Formations", group: "Shield Line", text: "Effect: Add 1 to save rolls for friendly units that did not move."},
    {name: "Moon Lantern", kind: "Artefacts of Power", group: "Relics", text: "Effect: Pick either the WIZARD (1) or PRIEST (1) keyword. This unit has that keyword for the rest of the battle."},
    {name: "Night Bolt", kind: "Spell Lore", group: "Lore of Night", text: "Declare: Pick a friendly WIZARD to cast this spell, pick a visible enemy unit within 18\" of it to be the target, then make a casting roll of 2D6. Effect: Inflict D3 mortal damage on the target."},
    {name: "Veil", kind: "Heroic Traits", group: "Heroic Traits", text: "Effect: Subtract 1 from hit rolls for shooting attacks that target this unit."},
    {name: "Undying", kind: "Battle Traits", group: "Battle Traits", text: "Effect: Heal (1) each friendly unit."},
    {name: "Renown Rule", kind: "Grand Host", group: "Battle Traits", text: "Effect: Friendly Night Knights units have WARD (5+)."},
    {name: "Moonlit Charge", kind: "Grand Host", group: "Heroic Traits", text: "Effect: While a friendly Grave Archers unit is wholly within 12\" of this unit, add 1 to its run rolls."},
    {name: "Court Hymn", kind: "Grand Host", group: "Grand Host Prayer Lore", text: "Declare: Pick a friendly PRIEST to chant this prayer. Effect: Heal (D3) a friendly unit."},
    {name: "Spear Drill", kind: "Spear Host", group: "Battle Traits", text: "Effect: Friendly Grave Archers units can run and still shoot."},
    {name: "Spear Order", kind: "Spear Host", group: "Regiment Abilities", text: "Effect: Friendly Night Knights units add 1 to charge rolls."},
    {name: "Old Scars", kind: "Old Scars", group: "Old Scars", text: "Effect: Friendly Night Knights units add 1 to wound rolls."}
  ]
};
const freqAos = {factions: {Testers: {lists: 40, units: {"Grave Archers": 36, "Night Knights": 2}}}};
// Army of Renown roster options in the aos_renown.json shape: the Grave King leads, only foot soldiers and 1 Night Knights
const renown = {armies: {TSA: {"Grand Host": {allow: [{unit: "Grave King"}, {kw: ["INFANTRY"], not: ["HERO"]}, {unit: "Night Knights", max: 1}], must: ["Grave King"], general: "Grave King", noRoR: true, noTerrain: true}}}};
module.exports = {forty, freq40, aos, freqAos, renown};
