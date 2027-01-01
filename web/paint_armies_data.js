/* Army color schemes for both games, in our own words. Each line is
 *   name | L or I | why | area:color, ... | note (optional)
 * L: colors published for that clan, chapter, legion and so on. I: our own idea from what the lore says about them.
 * The first color covers the most, and the rest follow in order. Color keys are in COLORS. What was checked, and
 * where, is in docs/DATA.md. Exposes WHPaintArmiesData. */
(function (root) {
  "use strict";
  // key: [name, example color, "metal" for a metallic]
  const COLORS = {
    black: ["Black", "#1c1d21"], charcoal: ["Charcoal", "#3a3d42"], grey: ["Grey", "#7d8388"], lightgrey: ["Light grey", "#b4b9bb"], white: ["White", "#f1efe8"], ivory: ["Ivory", "#e4dcc6"], bone: ["Bone", "#d9c79c"],
    sand: ["Sand", "#cdb27a"], tan: ["Tan", "#b9986b"], ochre: ["Ochre", "#b8863b"], brown: ["Brown", "#6b4226"], darkbrown: ["Dark brown", "#43291b"], rust: ["Rust", "#9a4a22"],
    red: ["Red", "#b5161b"], brightred: ["Bright red", "#d9261c"], crimson: ["Dark red", "#7a1218"], maroon: ["Maroon", "#5a1a2c"], pink: ["Pink", "#d7629a"], magenta: ["Magenta", "#a8246c"], orange: ["Orange", "#e5701e"], yellow: ["Yellow", "#f5c518"], paleyellow: ["Pale yellow", "#f3e08a"],
    green: ["Green", "#2f8f46"], darkgreen: ["Dark green", "#1f4a2e"], yellowgreen: ["Yellow-green", "#9ac52d"], olive: ["Olive", "#5f6432"], orkgreen: ["Ork green", "#4f8a2f"], swampgreen: ["Swamp green", "#7f8f4a"], palegreen: ["Pale green", "#a9c48a"], sickgreen: ["Sickly green", "#8a9a52"],
    teal: ["Teal", "#1b7f84"], darkteal: ["Dark teal", "#0f4a50"], turquoise: ["Turquoise", "#24a6a6"], skyblue: ["Sky blue", "#6db1d9"], iceblue: ["Ice blue", "#bfdde8"], blue: ["Blue", "#1f5fb0"], royal: ["Royal blue", "#1f3f8f"], navy: ["Navy", "#16264f"], slate: ["Grey-blue", "#4a5f73"], paleslate: ["Pale grey-blue", "#93a9ba"],
    purple: ["Purple", "#5e2f8c"], darkpurple: ["Dark purple", "#37204f"], violet: ["Violet", "#8457ad"], lilac: ["Lilac", "#b9a0cf"], flesh: ["Tan skin", "#d09a72"], paleflesh: ["Pale skin", "#e3c3ad"], deadflesh: ["Grey skin", "#a59a96"],
    gold: ["Gold", "#c2932f", "metal"], brass: ["Brass", "#b08d43", "metal"], bronze: ["Bronze", "#8f6236", "metal"], copper: ["Copper", "#b0673a", "metal"], silver: ["Silver", "#b4b9be", "metal"], steel: ["Steel", "#747b82", "metal"],
    glowgreen: ["Green glow", "#7be06a"], glowblue: ["Blue glow", "#7fd4f0"], gloworange: ["Orange glow", "#ff9a3a"], glowred: ["Red glow", "#f0452c"]
  };
  // figure: which preview figure suits the army
  const ARMIES = {
    "40k": {
      "Adepta Sororitas": {figure: "knight", schemes: `
Our Martyred Lady|L|The most seen Order, in mourning black with blood red.|Armor:black,Robes:red,Trim:white,Metal:gold
Bloody Rose|L|The most aggressive Order dresses for it.|Armor:red,Robes:ivory,Cloak lining:black,Metal:steel|Robes are white in some guides and black in others.
Sacred Rose|L|Calm and disciplined, in white with black cloaks lined in red.|Armor:white,Cloak:black,Lining:red,Metal:gold
Valorous Heart|L|Black on black with white linings, for an Order bent on atonement.|Armor:black,Robes:charcoal,Lining:white,Metal:silver
Argent Shroud|L|Bare silver armor under white cloaks with red linings.|Armor:silver,Cloak:white,Lining:red
Ebon Chalice|L|The oldest Order: black armor and white robes with a red under-layer.|Armor:black,Robes:white,Under-robe:red,Metal:gold`},
      "Adeptus Custodes": {figure: "knight", schemes: `
Golden guard|L|The classic look: gold all over with red cloth and plumes.|Armor:gold,Cloak:red,Gems:green,Leather:darkbrown
Shadowkeepers|L|Jailers of the Dark Cells, in black armor with gold trim.|Armor:black,Trim:gold,Cloak:crimson,Blade:glowblue
Dread Host|I|Sent out to make an example of traitors, so the cloth goes dark.|Armor:gold,Cloak:black,Plume:white,Gems:red
Emissaries Imperatus|I|They carry the Emperor's will, so white and sky blue read as holy.|Armor:gold,Cloak:white,Plume:skyblue,Gems:red
Solar Watch|I|Guardians of the Sol system, warmed up to a sunrise.|Armor:gold,Cloak:orange,Plume:paleyellow,Gems:blue`},
      "Adeptus Mechanicus": {figure: "knight", schemes: `
Mars|L|The red of the first forge world.|Robes:red,Armor:steel,Trim:white,Cables:black
Metalica|L|White robes over bright metal.|Robes:white,Armor:silver,Trim:red,Cables:black
Stygies VIII|L|Secretive, in black robes with dark red armor.|Robes:black,Armor:crimson,Trim:lightgrey,Metal:steel
Ryza|L|The plasma world wears orange.|Robes:orange,Armor:charcoal,Lining:red,Glow:glowblue
Agripinaa|L|Mars turned inside out: dark robes, red second.|Robes:charcoal,Armor:crimson,Trim:white,Metal:steel
Lucius|L|Red robes with dark plate and bone details.|Armor:charcoal,Robes:red,Trim:bone,Metal:steel
Graia|L|Red cloth over near-black plate, with bone.|Robes:crimson,Armor:black,Trim:bone,Metal:steel|Looks close to Lucius; the symbols tell them apart.`},
      "Adeptus Titanicus": {figure: "knight", schemes: `
Legio Gryphonicus|L|War Griffons: yellow and black over grey.|Armor:yellow,Panels:black,Plates:lightgrey,Metal:brass
Legio Ignatum|L|Fire Wasps in red, yellow and black.|Armor:red,Panels:yellow,Trim:black,Metal:brass
Lost to the warp|I|A traitor engine gone dark, lit from the inside.|Armor:black,Panels:crimson,Glow:gloworange,Metal:bronze`},
      "Aeldari": {figure: "knight", schemes: `
Ulthwé|L|Black armor with bone helmets, for a craftworld on the edge of the Eye.|Armor:black,Helmet:bone,Gems:red,Cloth:charcoal
Biel-Tan|L|White armor with green helmets and thorns.|Armor:white,Helmet:green,Thorns:darkgreen,Gems:red
Saim-Hann|L|The wild riders in bright red, set off with white and black.|Armor:brightred,Helmet:white,Details:black,Gems:skyblue
Iyanden|L|Yellow with blue helmets, and many more wraiths than living.|Armor:yellow,Helmet:blue,Gems:red,Cloth:navy
Alaitoc|L|The pathfinders' blue with yellow helmets.|Armor:blue,Helmet:yellow,Cloth:navy,Gems:red
Harlequins|I|No two dress alike. Pick three loud colors and repeat them in diamonds across the troupe.|Coat:magenta,Diamonds:yellow,Mask:white,Sash:turquoise
Ynnari|I|Followers of the god of the dead: red and bone over black.|Armor:crimson,Helmet:bone,Cloth:black,Glow:glowblue`},
      "Astra Militarum": {figure: "knight", schemes: `
Cadian Shock Troops|L|Khaki fatigues under green flak armor.|Armor:olive,Fatigues:sand,Metal:steel,Leather:brown
Death Korps of Krieg|L|Heavy greatcoats for an army that expects to die in a trench.|Coat:slate,Armor:charcoal,Metal:brass,Leather:brown
Catachan Jungle Fighters|L|Jungle green trousers, bare arms and red bandanas.|Trousers:darkgreen,Skin:flesh,Bandana:red,Metal:steel
Armageddon Steel Legion|L|Tan trench coats for the ash wastes.|Coat:tan,Armor:olive,Goggles:red,Metal:steel
Tallarn Desert Raiders|L|Loose desert cloth in sand and brown.|Cloth:sand,Wraps:ivory,Trousers:brown,Metal:steel
Mordian Iron Guard|L|Parade blue, pressed and polished.|Uniform:royal,Trim:red,Metal:brass,Belts:white
Valhallan Ice Warriors|L|Pale greatcoats against the snow.|Coat:ivory,Trousers:olive,Fur:brown,Metal:steel
Vostroyan Firstborn|L|Rich red coats, fur hats and old brass.|Coat:crimson,Armor:brass,Fur:darkbrown,Trousers:charcoal`},
      "Chaos Daemons": {figure: "brute", schemes: `
Khorne|L|Blood red skin, black horns and brass.|Skin:brightred,Horns:black,Metal:brass,Eyes:yellow
Nurgle|L|Rotting greens with pink sores and rust.|Skin:sickgreen,Sores:pink,Metal:rust,Horns:bone
Tzeentch|L|Pink and blue, always changing, with yellow flame.|Skin:pink,Second skin:blue,Flames:yellow,Metal:gold
Slaanesh|L|Pale skin with a shock of pink or purple.|Skin:paleflesh,Claws:violet,Hair:magenta,Leather:black
Shadow Legion|I|Daemons under one dark banner: keep each god's color, but only as an accent.|Skin:charcoal,Accent:crimson,Metal:bronze,Glow:gloworange`},
      "Chaos Knights": {figure: "knight", schemes: `
Iconoclast tyrant|I|A conqueror who still keeps his heraldry, just darker.|Armor:black,Panels:crimson,Trim:brass,Banner:bone
Dreadblade|I|A lone, cursed pilot. Each plate is a different shade of ruin.|Armor:charcoal,Panels:maroon,Glow:glowgreen,Trim:steel
Oath to Khorne|I|Red and brass, as the Blood God likes it.|Armor:red,Panels:black,Trim:brass,Skulls:bone
Gift of Nurgle|I|Corroded green plate weeping rust.|Armor:sickgreen,Panels:brown,Rust:rust,Trim:bronze
Pact with Tzeentch|I|Blue and yellow with gold, like a court magician.|Armor:blue,Panels:yellow,Trim:gold,Glow:glowblue
Lord of excess|I|Purple and pink, lacquered to a shine.|Armor:purple,Panels:pink,Trim:silver,Details:black`},
      "Chaos Space Marines": {figure: "knight", schemes: `
Black Legion|L|Abaddon's black, edged in gold.|Armor:black,Trim:gold,Cloth:red,Details:bone
Word Bearers|L|Deep red, covered in scripture.|Armor:crimson,Trim:silver,Scripts:bone,Details:black
Iron Warriors|L|Bare iron with hazard stripes.|Armor:steel,Trim:gold,Stripes:yellow,Second stripe:black
Night Lords|L|Midnight blue split with lightning.|Armor:navy,Trim:bronze,Lightning:iceblue,Wings:red
Alpha Legion|L|Shifting blue-green, like scales.|Armor:teal,Trim:silver,Scales:green,Details:navy
Red Corsairs|L|Red painted over old loyalties, with black crossed out.|Armor:red,Trim:black,Metal:brass,Details:bone`},
      "Death Guard": {figure: "knight", schemes: `
Plague Marines|L|Sickly green plate with tarnished bronze trim.|Armor:sickgreen,Trim:bronze,Rust:rust,Flesh:pink
Before the fall|L|The Legion as it was: plain off-white with dark green.|Armor:ivory,Trim:darkgreen,Metal:steel,Grime:brown
Drowned in rust|I|Armor so corroded that the metal has become the color.|Armor:rust,Trim:brown,Flesh:palegreen,Glow:glowgreen`},
      "Drukhari": {figure: "knight", schemes: `
Kabal of the Black Heart|L|Vect's own: black and silver, with maroon weapons.|Armor:black,Trim:silver,Weapons:maroon,Cloth:crimson
Kabal of the Flayed Skull|L|Raiders of the skies in red and black.|Armor:crimson,Trim:black,Metal:silver,Helmet:bone
Kabal of the Poisoned Tongue|L|Liars and poisoners in blue.|Armor:royal,Trim:skyblue,Poison:glowgreen,Cloth:black
Kabal of the Obsidian Rose|L|Master weaponsmiths in brown and black.|Armor:black,Trim:brown,Metal:bronze,Cloth:maroon|Some painting guides use dark red in place of brown.
Wych Cult|I|Arena fighters want to be seen: hot color against pale skin.|Armor:magenta,Skin:paleflesh,Hair:orange,Leather:black
Haemonculus Coven|I|Stitched grey skin and butcher's leather.|Skin:deadflesh,Leather:darkbrown,Blood:crimson,Fluid:glowgreen`},
      "Emperor’s Children": {figure: "knight", schemes: `
Flawless and fallen|L|Loud pink with black, and trim polished to a mirror.|Armor:pink,Plates:black,Trim:gold,Details:white
Palatine purple|L|The Legion before it fell: royal purple and gold.|Armor:purple,Trim:gold,Cloak:white,Details:red
Sensory overload|I|Clashing on purpose. Keep black between the bright areas so it still reads.|Armor:turquoise,Plates:magenta,Trim:silver,Details:black`},
      "Genestealer Cults": {figure: "brute", schemes: `
Four-armed Emperor|I|Purple skin shows the bloodline. The mining suits hide it.|Skin:lilac,Suit:orange,Armor:charcoal,Carapace:navy
Pauper Princes|I|Zealots and pilgrims: worn bone cloth and prophet's red.|Skin:lilac,Robes:bone,Armor:crimson,Carapace:darkpurple
Rusted Claw|I|They believe all metal must decay, so everything rusts.|Skin:paleflesh,Suit:tan,Armor:rust,Carapace:darkbrown
Bladed Cog|I|Flesh and machine together: Martian red beside alien purple.|Skin:lilac,Suit:red,Armor:steel,Glow:glowgreen
Hidden in plain sight|I|Copy your own Guard or hive colors, then let the skin give them away.|Skin:violet,Suit:olive,Armor:sand,Carapace:navy`},
      "Grey Knights": {figure: "knight", schemes: `
Silver brotherhood|L|Polished silver, with red, white and force weapons that glow.|Armor:silver,Heraldry:red,Parchment:ivory,Glow:glowblue
Purifier|I|The purest of the pure, lit by their own white fire.|Armor:silver,Heraldry:white,Flames:iceblue,Trim:gold
Battle-worn exorcists|I|A long war has dulled the shine.|Armor:steel,Heraldry:crimson,Parchment:bone,Glow:glowblue`},
      "Imperial Agents": {figure: "knight", schemes: `
Deathwatch|L|Black armor with one silver arm. The other shoulder keeps the home chapter's color.|Armor:black,Left arm:silver,Lenses:red,Chapter shoulder:blue
Witch hunters|I|Stern coats and candle light, for an Ordo Hereticus band.|Coat:black,Cloth:crimson,Parchment:bone,Metal:brass
Daemon hunters|I|Silver, white and holy gold, for an Ordo Malleus band.|Armor:silver,Cloth:white,Trim:gold,Seals:red
Alien hunters|I|Dark field gear with a flash of something stolen, for an Ordo Xenos band.|Coat:charcoal,Cloth:darkgreen,Metal:steel,Relic:glowgreen
Assassin|I|All black, so one glowing lens does the work.|Suit:black,Straps:charcoal,Lens:glowred,Blade:steel`},
      "Imperial Knights": {figure: "knight", schemes: `
House Terryn|L|The poster house, in blue with red and white.|Armor:blue,Panels:red,Details:white,Trim:gold
House Hawkshroud|L|Bright yellow with black and white. They answer every call for help.|Armor:yellow,Panels:black,Details:white,Trim:silver
House Cadmus|L|Forest green and yellow, for hunters.|Armor:darkgreen,Panels:yellow,Metal:steel,Trim:silver
House Griffith|L|Dragon slayers in tan with red and blue.|Armor:tan,Panels:red,Details:royal,Trim:gold
House Taranis|L|Sworn to Mars, in red and white.|Armor:red,Panels:white,Details:black,Trim:steel
House Raven|L|Red and black with hazard stripes, straight from the forge.|Armor:crimson,Panels:black,Stripes:yellow,Trim:steel
Freeblade|I|A knight with no house. Paint over old colors and leave some showing.|Armor:slate,Panels:ivory,Old paint:crimson,Trim:bronze`},
      "Leagues of Votann": {figure: "knight", schemes: `
Greater Thurian League|L|The largest league, in sea green and white.|Armor:teal,Suit:white,Details:charcoal,Metal:bronze
Trans-Hyperian Alliance|L|Explorers in bright orange.|Armor:orange,Suit:white,Details:charcoal,Metal:steel
Ymyr Conglomerate|L|Prized smiths in red.|Armor:red,Suit:charcoal,Details:ivory,Metal:brass|Sources differ: some guides show it in yellow.
Urani-Surtr Regulates|L|Grim survivors in green and brown.|Armor:darkgreen,Suit:brown,Details:tan,Metal:steel|Sources differ: some guides show a volcanic red.
Kronus Hegemony|L|The most warlike league, in black and orange.|Armor:black,Suit:charcoal,Details:orange,Metal:steel`},
      "Necrons": {figure: "knight", schemes: `
Sautekh Dynasty|L|The best known: cold steel, black and green fire.|Metal body:steel,Panels:black,Glow:glowgreen,Trim:silver
Szarekhan Dynasty|L|The Silent King's weathered bronze, with blue-green.|Metal body:bronze,Panels:darkteal,Glow:glowgreen,Trim:gold
Novokh Dynasty|L|Crimson, after the blood rites of their living days.|Panels:crimson,Metal body:steel,Glow:glowgreen,Trim:gold
Nephrekh Dynasty|L|Sun worshipers who turn to living gold.|Metal body:gold,Panels:ivory,Glow:glowgreen,Trim:bronze
Nihilakh Dynasty|L|Proud hoarders in gold and turquoise.|Metal body:gold,Panels:turquoise,Glow:glowblue,Trim:white
Mephrit Dynasty|I|They once killed stars, so their guns burn orange.|Metal body:steel,Panels:charcoal,Glow:gloworange,Trim:copper
Destroyer Cult|I|Madness shows as red eyes in dead metal.|Metal body:charcoal,Panels:black,Glow:glowred,Trim:bronze`},
      "Orks": {figure: "brute", schemes: `
Goffs|L|The biggest and meanest. Black, broken up with white and red checks.|Skin:orkgreen,Armor:black,Checks:white,Details:red
Evil Sunz|L|Red ones go faster. Add yellow flames.|Skin:orkgreen,Armor:brightred,Flames:yellow,Trousers:darkbrown
Bad Moons|L|The richest clan, in flashy yellow with black.|Skin:orkgreen,Armor:yellow,Flames:black,Metal:gold
Deathskulls|L|Lucky blue, on gear looted from everyone else.|Skin:orkgreen,Armor:blue,Looted plate:olive,Checks:white
Snakebites|L|Old-fashioned: hides, bone and brown leather.|Skin:orkgreen,Leather:brown,Furs:tan,Bone:bone
Blood Axes|L|Sneaky gits who use camouflage.|Skin:orkgreen,Camo:olive,Second camo:sand,Details:crimson
Freebooterz|I|Pirates answer to no clan. Loud coats, loot and a skull flag.|Skin:orkgreen,Coat:crimson,Trousers:purple,Metal:gold
Beast Snaggas|I|Hunters covered in trophies, close to the Snakebites but bloodier.|Skin:orkgreen,Leather:darkbrown,War paint:red,Bone:bone`},
      "Space Marines": {figure: "knight", schemes: `
Ultramarines|L|Blue with gold, by the book.|Armor:blue,Trim:gold,Symbols:white,Details:red
Blood Angels|L|Red and noble, with black and gold.|Armor:red,Weapons:black,Trim:gold,Details:bone
Dark Angels|L|Dark green with bone robes. The Deathwing wears bone armor and the Ravenwing black.|Armor:darkgreen,Robes:bone,Details:red,Weapons:black
Space Wolves|L|Winter grey-blue with pelts, yellow and red.|Armor:paleslate,Markings:yellow,Details:red,Fur:lightgrey
Imperial Fists|L|Yellow like a warning sign, with black and red.|Armor:yellow,Trim:black,Details:red,Metal:steel
Black Templars|L|Black armor, white shoulders and red seals.|Armor:black,Shoulders:white,Cloth:red,Parchment:bone
Salamanders|L|Green with black, and flames everywhere.|Armor:green,Shoulders:black,Flames:orange,Skin:charcoal
Raven Guard|L|Black for the shadows, with white.|Armor:black,Symbols:white,Lenses:red,Metal:steel
Iron Hands|L|Black armor and bare steel. The flesh is weak.|Armor:black,Metal:silver,Symbols:white,Lenses:red
White Scars|L|White with red slashes, for riders of the steppe.|Armor:white,Markings:red,Leather:brown,Metal:gold
Crimson Fists|L|Dark blue, with the fists that name them.|Armor:navy,Fists:crimson,Symbols:white,Metal:steel
Flesh Tearers|L|Dried blood and black.|Armor:crimson,Helmet:black,Lenses:green,Metal:steel`},
      "T’au Empire": {figure: "knight", schemes: `
T’au Sept|L|Ochre armor with white markings.|Armor:ochre,Cloth:darkbrown,Markings:white,Lenses:red
Vior’la|L|Hot-blooded, in white with red.|Armor:white,Cloth:charcoal,Markings:red,Lenses:green
Farsight Enclaves|L|The breakaway worlds wear red.|Armor:red,Cloth:charcoal,Markings:bone,Lenses:green
Sa’cea|L|City fighters in grey-blue with orange.|Armor:slate,Cloth:charcoal,Markings:orange,Lenses:glowblue
Bork’an|L|The scholars' sept in pale jade.|Armor:palegreen,Cloth:charcoal,Markings:white,Lenses:red
Dal’yth|L|Camouflage in greys and browns.|Armor:grey,Cloth:brown,Markings:white,Lenses:orange
Kroot kindred|I|Hunters take the colors of what they eat. Earth tones with bright quills.|Skin:tan,Leather:brown,Quills:orange,Stripes:darkgreen`},
      "Thousand Sons": {figure: "knight", schemes: `
Rubric Marines|L|Blue and gold, with yellow stripes on the headdress.|Armor:blue,Trim:gold,Headdress:yellow,Gems:red
Prospero, before the fire|L|The Legion before its curse: deep red with ivory and gold.|Armor:crimson,Trim:gold,Robes:ivory,Gems:blue
Cult of Change|I|Let the warp bleed through: blue turning to violet and pink.|Armor:purple,Trim:gold,Flames:pink,Robes:turquoise`},
      "Tyranids": {figure: "brute", schemes: `
Hive Fleet Leviathan|L|Bone skin with purple plates.|Skin:bone,Carapace:purple,Claws:black,Tongue:pink
Hive Fleet Behemoth|L|The first to arrive: red skin and dark blue plates.|Skin:red,Carapace:navy,Claws:bone,Eyes:yellow
Hive Fleet Kraken|L|Pale skin with bright red plates.|Skin:ivory,Carapace:red,Claws:black,Tongue:maroon
Hive Fleet Gorgon|L|The fleet that adapts, in vivid green with bone plates.|Skin:green,Carapace:bone,Claws:darkbrown,Eyes:orange|One guide swaps these: pale skin with green plates.
Hive Fleet Jormungandr|L|Burrowers with black skin and yellow-brown plates.|Skin:charcoal,Carapace:ochre,Claws:bone,Eyes:red
Hive Fleet Hydra|L|Purple over near-black.|Skin:violet,Carapace:black,Claws:bone,Eyes:yellowgreen
Hive Fleet Kronos|L|Warp hunters in red and black.|Skin:charcoal,Carapace:crimson,Claws:bone,Glow:glowblue
Your own splinter fleet|I|Match the plates to the world it just ate. This one fed on a reef.|Skin:iceblue,Carapace:darkteal,Claws:orange,Tongue:pink`},
      "World Eaters": {figure: "knight", schemes: `
Blood for Khorne|L|Red armor, brass trim and skulls.|Armor:red,Trim:brass,Skulls:bone,Leather:darkbrown
War Hounds' white|L|The Legion in its first days: white with blue.|Armor:white,Shoulders:blue,Metal:steel,Blood:crimson
Butcher's black|I|So much dried blood that the red has gone dark.|Armor:maroon,Trim:bronze,Plates:black,Glow:glowred`}
    },
    aos: {
      "Beasts of Chaos": {figure: "brute", schemes: `
Wild herd|L|Brown fur, rough hide and stolen metal.|Fur:brown,Hide:flesh,Cloth:red,Horns:bone
Darkwalkers|I|They strike from the gloom, so black fur and cold eyes.|Fur:black,Hide:deadflesh,Cloth:darkpurple,Horns:charcoal
Gavespawn|I|Warped by mutation, with skin that should not be that color.|Fur:violet,Hide:pink,Cloth:darkteal,Horns:bone`},
      "Blades of Khorne": {figure: "brute", schemes: `
Blood and brass|L|The classic: red armor, brass and bare skin.|Skin:flesh,Armor:red,Trim:brass,Skulls:bone
Goretide|I|The endless horde, darker and dirtier.|Skin:flesh,Armor:crimson,Trim:bronze,Fur:darkbrown
Skullfiend Tribe|I|Collectors above all: lead with bone.|Skin:paleflesh,Armor:black,Skulls:ivory,Cloth:red
Daemons of the Blood God|L|Red from horn to hoof.|Skin:brightred,Armor:brass,Horns:black,Eyes:yellow`},
      "Bonesplitterz": {figure: "brute", schemes: `
Savage orruks|L|Green skin, war paint and not much else.|Skin:orkgreen,War paint:white,Hides:tan,Bone:bone
Icebone|I|From the frozen wastes, painted in frost.|Skin:teal,War paint:iceblue,Hides:lightgrey,Bone:ivory
Drakkfoot|I|Fire dancers with hot-colored paint.|Skin:orkgreen,War paint:orange,Hides:crimson,Bone:bone`},
      "Cities of Sigmar": {figure: "knight", schemes: `
Hammerhal Aqsha|L|The fire-side city: orange cloth and red shields.|Cloth:orange,Armor:steel,Shield:red,Trim:gold
Hammerhal Ghyra|L|The life-side city in muted green.|Cloth:olive,Armor:steel,Shield:ivory,Trim:bronze
Hallowheart|L|Mages and miners in grey-blue, with brassy armor.|Cloth:slate,Armor:brass,Shield:white,Gems:purple
Vindicarum|L|The pious city in rich teal.|Cloth:teal,Armor:steel,Shield:ivory,Trim:gold
Greywater Fastness|L|The gun city: dark grey-green against fiery yellow.|Cloth:darkgreen,Armor:steel,Shield:yellow,Smoke:charcoal
Tempest’s Eye|L|The city of fliers in pale blue and bone.|Cloth:skyblue,Armor:silver,Shield:bone,Trim:gold
The Living City|L|Built with the forest, in green and brown.|Cloth:green,Armor:bronze,Shield:brown,Trim:ivory
Anvilgard|L|The harbor city in black. Sea green suits its corsairs.|Cloth:black,Armor:steel,Scales:darkteal,Trim:bronze`},
      "Daughters of Khaine": {figure: "knight", schemes: `
Hagg Nar|L|Morathi's own sect, in red lacquer and plunder.|Armor:red,Skin:paleflesh,Hair:black,Metal:gold
Khailebron|L|Spies in dark blue and dull violet.|Armor:navy,Cloth:violet,Skin:paleflesh,Metal:steel
The Kraith|I|The Crimson Cult, merciless and without a temple.|Armor:crimson,Cloth:black,Skin:paleflesh,Hair:white
Draichi Ganeth|I|Executioners: clean white, so the blood shows.|Armor:steel,Cloth:white,Hair:crimson,Skin:paleflesh
Khelt Nar|I|Shadow raiders, all smoke and bruise.|Armor:charcoal,Cloth:darkpurple,Hair:lilac,Metal:silver`},
      "Disciples of Tzeentch": {figure: "knight", schemes: `
Arcanite cult|L|Blue and gold, with flames that change color.|Armor:blue,Trim:gold,Flames:pink,Feathers:yellow
Hosts Duplicitous|I|Nothing is what it seems: two colors that swap from model to model.|Armor:turquoise,Trim:gold,Flames:magenta,Feathers:purple
Guild of Summoners|I|Cult robes by candle light, waiting on a greater daemon.|Robes:purple,Trim:bronze,Flames:glowblue,Feathers:iceblue
Daemon host|L|Horrors in pink, then blue, with yellow fire.|Skin:pink,Second skin:blue,Flames:yellow,Metal:gold`},
      "Flesh-eater Courts": {figure: "brute", schemes: `
The mad court|L|Pale dead skin, dark hair and raw meat.|Skin:deadflesh,Blood:crimson,Bone:bone,Cloth:darkbrown
Hollowmourne|I|They think they are knights, so give them scraps of heraldry.|Skin:paleflesh,Cloth:royal,Bone:bone,Metal:brass
Blisterskin|I|Burned by the sun they believe blesses them.|Skin:pink,Cloth:yellow,Bone:ivory,Sores:brightred
Gristlegore|I|The most savage, and soaked in it.|Skin:deadflesh,Blood:brightred,Cloth:black,Bone:bone`},
      "Gloomspite Gitz": {figure: "brute", schemes: `
Moonclan|L|Black robes, green noses and a yellow moon.|Skin:green,Robes:black,Moon:yellow,Mushrooms:red
Squig herd|L|Red and round, with teeth.|Squig:brightred,Robes:black,Mouth:pink,Teeth:bone
Troggherd|I|Cave-damp skin with mold.|Skin:slate,Belly:palegreen,Mold:yellowgreen,Hides:brown
Spiderfang|I|Forest riders in feathers and venom.|Skin:green,Spiders:darkpurple,Feathers:red,Venom:glowgreen
Jaws of Mork|I|All squigs, no plan. Mix reds and oranges.|Squig:orange,Robes:charcoal,Mouth:magenta,Teeth:bone`},
      "Hedonites of Slaanesh": {figure: "knight", schemes: `
Decadent host|L|Pale skin with pink, purple and polished metal.|Armor:violet,Skin:paleflesh,Silk:pink,Metal:silver
Invaders|I|Proud rivals who each want the best color.|Armor:magenta,Skin:paleflesh,Silk:black,Metal:gold
Pretenders|I|They believe they deserve a throne.|Armor:white,Skin:lilac,Silk:purple,Metal:gold
Godseekers|I|Racing after a scent, bright as a banner.|Armor:turquoise,Skin:paleflesh,Silk:magenta,Metal:silver`},
      "Helsmiths of Hashut": {figure: "knight", schemes: `
Forge lords|L|Black and red with a lot of brass.|Armor:black,Cloth:red,Metal:brass,Beard:charcoal
Volcanic ash|I|Grey dust over everything and fire in the cracks.|Armor:charcoal,Cloth:lightgrey,Metal:bronze,Glow:gloworange
Bull god's bronze|I|Temple guard, polished for Hashut.|Armor:bronze,Cloth:crimson,Beard:black,Gems:green`},
      "Idoneth Deepkin": {figure: "knight", schemes: `
Ionrach|L|The leading enclave, in sea blues with pale skin.|Armor:teal,Robes:blue,Skin:paleflesh,Metal:gold
Dhom-hain|L|Hunters in soft green armor.|Armor:palegreen,Robes:brown,Skin:paleflesh,Metal:bronze
Fuethán|L|From the realm of fire, in reds and oranges.|Armor:crimson,Robes:orange,Skin:iceblue,Metal:bronze
Mor’phann|L|From the realm of death, dark purple-black with bone.|Armor:darkpurple,Robes:black,Skin:bone,Metal:silver
Briomdar|L|Raiders in green cloth and green-silver plate.|Robes:green,Armor:silver,Trim:palegreen,Metal:gold
Nautilar|I|They ride an ancient sea beast: barnacle and deep water.|Armor:slate,Robes:darkteal,Skin:lightgrey,Metal:brass`},
      "Ironjawz": {figure: "brute", schemes: `
Classic Ironjawz|L|The box-art look: heavy yellow plate with black checks.|Skin:orkgreen,Armor:yellow,Checks:black,Metal:steel
Ironsunz|L|Show-offs in yellow with red.|Skin:orkgreen,Armor:yellow,Spikes:red,Metal:copper|Some books show them with black in place of red.
Bloodtoofs|L|Fast and angry, in red with yellow.|Skin:orkgreen,Armor:brightred,Details:yellow,Metal:steel
Da Choppas|I|Warchanters set the beat. Dark iron lets their paint shout.|Skin:orkgreen,Armor:charcoal,War paint:white,Details:orange
Big Waaagh!|I|One army from two: repeat this red spot on your Kruleboyz to tie them together.|Skin:orkgreen,Armor:ochre,Shared spot:red,Metal:steel`},
      "Kharadron Overlords": {figure: "knight", schemes: `
Barak-Nar|L|The leading sky-port, in dark blue.|Suit:navy,Armor:brass,Leather:brown,Lenses:glowblue|Citadel also sells a base paint called Barak-Nar Burgundy.
Barak-Zilfin|L|The best sailors in tempest blue and bronze.|Suit:blue,Armor:bronze,Leather:darkbrown,Lenses:gloworange
Barak-Zon|L|The city of the sun in red and gold.|Suit:red,Armor:gold,Leather:black,Lenses:glowblue
Barak-Mhornar|L|Pirates in midnight blue, battered by hard sailing.|Suit:navy,Armor:steel,Leather:charcoal,Lenses:glowgreen
Barak-Urbaz|I|The market city. Dress like money.|Suit:darkgreen,Armor:gold,Leather:tan,Lenses:gloworange
Barak-Thryng|I|The most traditional port, with old copper and stone.|Suit:slate,Armor:copper,Leather:brown,Runes:turquoise`},
      "Khazalite Holds": {figure: "knight", schemes: `
Hold clans|I|Traditional duardin: steel, deep blue and ancestral gold.|Armor:steel,Cloth:royal,Trim:gold,Beard:orange|The army is new, so these first three are our ideas, not its official clans.
Stone wardens|I|Armor to match the mountain and its war statues.|Armor:steel,Cloth:charcoal,Stone:lightgrey,Runes:glowblue
Reclaimers|I|Back to take a lost hold, in colors remembered from it.|Armor:bronze,Cloth:darkgreen,Trim:ivory,Beard:white
Vostarg lodge|L|Fyreslayers, now part of the Holds: fiery hair, bare skin and gold.|Skin:flesh,Hair:orange,Metal:gold,Cloth:red
Greyfyrd lodge|I|Another old lodge, with ash in the beard.|Skin:flesh,Hair:lightgrey,Metal:gold,Cloth:slate`},
      "Kruleboyz": {figure: "brute", schemes: `
Swamp dwellers|L|Murky green skin, rusty metal and old leather.|Skin:swampgreen,Armor:rust,Leather:darkbrown,Bone:bone
Big Yellers|I|The loud-mouthed archers. The name asks for yellow.|Skin:swampgreen,Armor:yellow,Leather:brown,Metal:steel
Grinnin’ Blades|I|They come out of the mist, so go cold and grey.|Skin:swampgreen,Armor:slate,Cloth:darkteal,Metal:steel
Skulbugz|I|Creepy-crawlies and masks: bone, black and a sting of purple.|Skin:sickgreen,Armor:black,Bone:bone,Bugs:violet
Big Waaagh!|I|Made to sit beside Ironjawz: same red spot, dirtier metal.|Skin:swampgreen,Armor:rust,Shared spot:red,Leather:brown`},
      "Lumineth Realm-lords": {figure: "knight", schemes: `
Light of Hysh|L|White robes, pale blue and gold.|Robes:white,Armor:silver,Cloth:skyblue,Metal:gold
Ymetrica|I|The mountain nation: stone and snow.|Robes:white,Armor:lightgrey,Cloth:slate,Metal:bronze
Syar|I|Proud makers, in rich crafted color.|Robes:ivory,Armor:gold,Cloth:crimson,Gems:teal
Iliatha|I|Twins and unity: soft matching tones.|Robes:white,Armor:silver,Cloth:pink,Gems:lilac
Zaitrec|I|The moon nation, in night blue and silver.|Robes:navy,Armor:silver,Cloth:lilac,Glow:glowblue`},
      "Maggotkin of Nurgle": {figure: "brute", schemes: `
Rotbringers|L|Green armor, sick flesh and rust.|Skin:palegreen,Armor:sickgreen,Rust:rust,Sores:pink
Drowned Men|I|Plague from the water: sea rot and barnacles.|Skin:deadflesh,Armor:darkteal,Rust:copper,Slime:yellowgreen
Blessed Sons|I|Proud of every gift, with flesh pinker than is healthy.|Skin:pink,Armor:brown,Sores:crimson,Metal:bronze
Daemons of Nurgle|L|Green bellies with pink sores and bone horns.|Skin:sickgreen,Sores:pink,Metal:rust,Horns:bone`},
      "Nighthaunt": {figure: "knight", schemes: `
Restless dead|L|Pale blue-green ghosts trailing into shadow, with rusted iron.|Shroud:turquoise,Glow:iceblue,Metal:rust,Shadow:darkteal
Emerald Host|L|Cursed knights with a green glow.|Shroud:green,Glow:glowgreen,Metal:steel,Shadow:darkgreen
Scarlet Doom|I|Brides of war in blood-dark veils.|Shroud:crimson,Glow:pink,Metal:silver,Shadow:maroon
Reikenor’s Condemned|I|The candle-lit reaper: cold shrouds, warm flame.|Shroud:slate,Glow:gloworange,Metal:bronze,Shadow:black`},
      "Ogor Mawtribes": {figure: "brute", schemes: `
Mawtribe|L|Big bellies, leather and iron gut plates.|Skin:flesh,Trousers:brown,Gut plate:steel,Cloth:red
Bloodgullet|I|Butchers lead here. Plenty of stained aprons.|Skin:paleflesh,Apron:crimson,Gut plate:rust,Trousers:darkbrown
Underguts|I|Gunners black with powder.|Skin:deadflesh,Trousers:charcoal,Gut plate:steel,Cloth:yellow
Boulderhead|I|Beast riders of the ice, in furs and frost.|Skin:paleslate,Furs:white,Gut plate:steel,Hides:brown
Winterbite|I|The everwinter chases them, so let it win.|Skin:iceblue,Furs:lightgrey,Gut plate:silver,Cloth:navy`},
      "Ossiarch Bonereapers": {figure: "knight", schemes: `
Mortis Praetorians|L|Katakros's own: glossy black armor edged in purple over pale bone.|Bone:bone,Armor:black,Edges:purple,Metal:gold
Petrifex Elite|L|Fossil-grey bone with dark red armor.|Bone:grey,Armor:crimson,Metal:gold,Glow:glowblue|Another guide gives them black armor with gold.
Stalliarch Lords|L|Riders with bare metal armor and red.|Bone:bone,Armor:steel,Cloth:red,Leather:darkbrown
Ivory Host|L|Clean ivory bone with dark grey armor, hiding a frenzy.|Bone:ivory,Armor:charcoal,Cloth:crimson,Metal:brass
Null Myriad|L|Grey bone and green, from the edge of death.|Bone:lightgrey,Armor:darkgreen,Runes:glowgreen,Metal:steel
Crematorians|L|Charred bone and bronze, still burning.|Bone:charcoal,Armor:bronze,Glow:gloworange,Ash:lightgrey`},
      "Seraphon": {figure: "brute", schemes: `
Dracothion’s Tail|L|Blue scales with bright yellow markings down the back.|Scales:blue,Markings:yellow,Armor:gold,Belly:iceblue
Fangs of Sotek|L|Red scales, for followers of the serpent god.|Scales:brightred,Markings:black,Armor:gold,Belly:paleyellow
Star-born|L|The common look: blue scales and gold.|Scales:skyblue,Crest:navy,Armor:gold,Cloth:red
Koatl’s Claw|I|Gone wild in the realm of beasts: jungle and mud.|Scales:olive,Crest:orange,Armor:bronze,Belly:sand
Thunder Lizard|I|Raised on metal magic in Chamon, with a copper sheen.|Scales:teal,Crest:copper,Armor:bronze,Belly:tan`},
      "Skaven": {figure: "brute", schemes: `
Clans Verminus|L|The swarm itself: red rags, brown fur, rusty armor.|Fur:brown,Cloth:red,Armor:rust,Warpstone:glowgreen
Clans Skryre|L|Mad engineers in teal with brass.|Fur:darkbrown,Cloth:teal,Armor:brass,Warpstone:glowgreen
Clans Pestilens|L|Plague monks in sickly green.|Fur:tan,Cloth:sickgreen,Armor:bronze,Sores:pink
Clans Moulder|L|Breeders in drab yellow, around raw mutant flesh.|Flesh:pink,Cloth:ochre,Armor:rust,Fur:brown
Clans Eshin|L|Assassins in black and blue-grey.|Fur:black,Cloth:slate,Armor:steel,Poison:glowgreen
Masterclan|I|Grey seers: pale fur and far too much ambition.|Fur:lightgrey,Cloth:darkpurple,Armor:gold,Warpstone:glowgreen`},
      "Slaves to Darkness": {figure: "knight", schemes: `
Chaos Warriors|L|Black plate with brass and fur.|Armor:black,Trim:brass,Cloak:crimson,Fur:brown
Darkoath|L|Tribes in hides and bare skin, still earning their armor.|Skin:flesh,Hides:brown,Cloth:slate,Metal:bronze
Knights of the Empty Throne|I|The Varanguard: the darkest plate and the richest trim.|Armor:black,Trim:gold,Cloak:darkpurple,Glow:glowred
Ravagers|I|Warlords out for glory, each with their own banner.|Armor:steel,Trim:bronze,Cloak:red,Fur:tan
Host of the Everchosen|I|Archaon's own: every god's color, held in check by black.|Armor:charcoal,Trim:gold,Cloak:maroon,Eyes:yellow`},
      "Sons of Behemat": {figure: "brute", schemes: `
Mega-gargant|L|Weathered skin, patched hides and whatever they picked up.|Skin:flesh,Cloth:brown,Hides:tan,Loot:steel
Taker Tribe|I|Kraken-eaters from the coast, with nets and sea stains.|Skin:paleflesh,Cloth:teal,Nets:sand,Loot:copper
Stomper Tribe|I|Warstompers wear the armies they flattened.|Skin:flesh,Cloth:crimson,Hides:darkbrown,Loot:steel
Breaker Tribe|I|Gatebreakers hate walls. Dust them in broken stone.|Skin:deadflesh,Cloth:olive,Stone:lightgrey,Loot:rust`},
      "Soulblight Gravelords": {figure: "knight", schemes: `
Legion of Blood|L|Proud vampires in red and black with gold.|Armor:red,Cloth:black,Trim:gold,Skin:paleflesh
Kastelai Dynasty|I|Blood Knights whose armor drank a hundred duels.|Armor:crimson,Cloth:bone,Trim:bronze,Skin:deadflesh
Vyrkos Dynasty|I|Wolf-blooded, in grey fur and cold blue.|Armor:steel,Cloth:slate,Fur:lightgrey,Skin:paleflesh
Avengorii Dynasty|I|Monsters who have stopped hiding it.|Skin:lilac,Wings:darkpurple,Cloth:crimson,Claws:black
Legion of Night|I|Patient plotters in midnight colors.|Armor:navy,Cloth:black,Trim:silver,Bone:bone`},
      "Stormcast Eternals": {figure: "knight", schemes: `
Hammers of Sigmar|L|The first forged, in gold and blue.|Armor:gold,Cloth:royal,Shield:blue,Details:white
Hallowed Knights|L|The faithful in silver, with royal blue and gold.|Armor:silver,Cloth:royal,Trim:gold,Details:white
Anvils of the Heldenhammer|L|Heroes of the dead, in black.|Armor:black,Trim:gold,Cloth:crimson,Details:bone
Celestial Vindicators|L|Vengeance in turquoise.|Armor:turquoise,Trim:gold,Cloth:red,Details:white
Astral Templars|L|Beast hunters in dark purple with pelts.|Armor:darkpurple,Trim:gold,Furs:brown,Cloth:bone
Knights Excelsior|L|Merciless, in white with blue.|Armor:white,Shield:blue,Trim:gold,Cloth:slate`},
      "Sylvaneth": {figure: "brute", schemes: `
Oakenbrow|L|The eldest glade: warm bark with crimson leaves.|Bark:olive,Leaves:crimson,Heartwood:tan,Sigils:gloworange
Winterleaf|L|Pale and grieving, with icy leaves and green sigils.|Bark:lightgrey,Leaves:iceblue,Heartwood:white,Sigils:glowgreen
Dreadwood|L|Moonlight and shadow, with an angry red glow.|Bark:charcoal,Leaves:paleslate,Heartwood:lightgrey,Sigils:glowred
Harvestboon|L|The youngest glade: silver bark, fresh green and sunrise yellow.|Bark:lightgrey,Leaves:green,Blossom:yellow,Sigils:glowgreen
Gnarlroot|I|Keepers of old magic, in every color of autumn.|Bark:darkbrown,Leaves:orange,Heartwood:tan,Sigils:glowblue
Heartwood|I|Warriors first: strong plain greens.|Bark:brown,Leaves:darkgreen,Heartwood:tan,Sigils:yellow
Ironbark|I|Smiths who trade with duardin. Bark like worked iron.|Bark:slate,Leaves:olive,Heartwood:rust,Sigils:gloworange`}
    }
  };
  const parse = text => text.trim().split("\n").map(line => { const [name, tag, why, colors, note] = line.split("|");
    return {name, lore: tag === "L", why, note: note || "", colors: colors.split(",").map(c => { const at = c.lastIndexOf(":"), key = c.slice(at + 1), [label, hex, metal] = COLORS[key]; return {area: c.slice(0, at), key, label, hex, metal: !!metal}; })}; });
  const armies = {}; for (const [g, list] of Object.entries(ARMIES)) { armies[g] = {}; for (const [n, a] of Object.entries(list)) armies[g][n] = {figure: a.figure, schemes: parse(a.schemes)}; }
  const api = {COLORS, armies};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WHPaintArmiesData = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
