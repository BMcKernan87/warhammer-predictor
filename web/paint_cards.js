/* Card deck: two hundred five-color palettes to draw at random or browse, each with a small scene drawn from its own
 * colors. The palettes, names and scenes were made for this page. Every card is worked out in the person's own
 * paints, matched to bottles of a chosen brand, and ready to try on a figure. Exposes WHPaintCards. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const Mix = node ? require("./paint_mix.js") : root.WHPaintMix, Data = node ? require("./paint_armies_data.js") : root.WHPaintArmiesData, Armies = node ? require("./paint_armies.js") : root.WHPaintArmies;
  const PAGE = 48, KEY = "wh-paint-cards-v1", ROLES = ["Main", "Second", "Third", "Accent", "Dark"];
  // name | scene | main, second, third, accent, dark. Order is fixed, so add new cards at the end: a kept card is remembered by its number.
  const TEXT = {F: `
Mossy Shrine|forest|5f7d3a,8a8f86,c9b98a,d9542b,26342a
Dragon's Hoard|cavern|a81f2b,c9922e,5b2a1e,2fa39a,1f1518
Frost Witch|peaks|a9cfe0,5b7fa6,ece8f2,b5306a,27304d
Swamp Lantern|forest|55683a,7c6a45,a9b98a,f2b53a,20302e
Royal Hunt|keep|2c5a3c,7a3b22,d8c292,c3262e,1d2420
Moonlit Thief|keep|34406b,6d6f86,a7b4d0,e8c65a,16182a
Ember Priest|cavern|d4551f,6b2430,e9cf9c,5aa7b5,241a20
Mermaid's Bargain|sea|1f8c8a,7fc7b0,e6d3b3,e0607a,123a4a
Old Battlefield|peaks|7b6a55,9b9a8c,d3c4a6,9e2b25,332c28
Fey Court|forest|8c5fb0,79b98a,f0c9da,f2d24b,33264d
Grave Garden|forest|5d7a74,8f86a3,cfd3bf,b7d93f,25282f
Harvest Moon|peaks|c9752d,7d4a2a,ecd49a,4d5fa0,2f2430
Salt and Iron|sea|4c6a80,8b7a6a,d5dcd6,cf5a2a,1c2a36
Gilded Saint|keep|ece3cc,c79a3a,8d2f3c,3f78b8,3c2f2a
Thornwood|forest|6a3f4f,4f6b45,b89f7c,e6456a,1f2422
Desert Caravan|dunes|d49a55,2f7f8c,f0dcb0,b8322f,4b2f2a
Storm Giant|peaks|5a7fa8,9fb0bb,3f4a5f,f4d65a,1e2433
Alchemist|cavern|7a8f2f,8a5a34,dcc9a0,a83fa0,2a2b26
Crow Court|keep|3b3d49,6f5a78,b9b2b5,d13a3a,17161c
Spring Knight|keep|7fb24a,f1ecd9,4f86b5,f08a3c,2d4030
Basilisk|dunes|4f8f6a,c7b45a,8a5a3c,e2433a,1f302c
Candle Library|keep|8a5a33,5b2f3f,e2c893,f6a63a,2a1d22
Kraken Hunters|sea|2f4f6f,b5562f,c8c3a8,62c9b8,161f2c
Winter Wolf|peaks|8797a6,d9e2e6,5a4b44,c98a2b,2b3340
Blood Orchard|forest|8e1f33,5a7040,e3b98c,f2a93b,2b1a22
Jade Temple|keep|3f9a7a,d9c7a0,a33a2a,f0b83a,1d3833
Nightshade|cavern|5b3c8c,2f6f6a,b3a3cf,e7e04f,1d1730
Copper Golem|cavern|b5683a,4fa08f,7d5240,f4e0a8,2d2624
Autumn Duel|forest|b3432a,d9a03c,6e5a3c,3f8fa3,2c211f
Pearl Diver|sea|6fb3c8,f0e6dc,3f6f9a,f07a5a,1f3550
Toadstool Ring|mushrooms|b23a34,efe3cc,6f7f4a,5fb8c9,2b2a2e
Bridge Troll|bridge|6f8a6a,8a6f58,c9cdb8,e07a2f,26302f
Ash Mountain|volcano|4b4547,8d4a35,b7a79a,ff7a24,1c191c
Standing Stones|ruins|8f9a8c,5b7a4a,d9d5bb,7a4fb5,2c332f
Lion Banner|banner|c8962b,8c1f2c,f0e2bf,2f6fa8,2b1c1c
Rose Order|banner|d98fa3,f3e7e2,6a7f6a,a81f45,38282f
Hedge Wizard|mushrooms|4a6fa0,8aa05a,e6d7ae,e8a02f,24293a
Raven Ford|bridge|3f4a63,7f8a95,c2b9a4,c7362f,171b26
Obsidian Court|volcano|38324a,2f8f84,c9b8c4,e8a02f,0e0c14
Sunken Temple|ruins|3f8f84,b7a676,d9e3cf,e25f45,1c3636
Honey Knight|banner|e0a63a,4f5a45,f5e6bd,a83f5f,2b261f
Plague Village|keep|8d9a4f,7a6a5a,d6d0aa,9a3f6a,2a2c22
Bog Oracle|forest|4f5f4a,a8703f,c6cfa4,d04fa0,1f2826
Silver Stag|forest|a9b4b5,4a6f5a,e8e6da,c8742b,27342f
Ruby Miner|cavern|7d4b3a,a98a63,e0cfa8,d6244a,261b1a
Gull Coast|sea|8fb2bd,e9dfc8,5a7480,e0a12f,253540
Pirate Queen|sea|8c2f48,2f6b75,e3cfa0,f0b030,231a28
Sun Nomads|dunes|e3ab54,a8482f,f5e7c4,2f8f9a,40261f
Bone Desert|dunes|ddd2b4,a68a68,7a6f78,3f9fa0,3a3130
Highland Clan|peaks|4f7350,8f6f9a,c3c8a8,d9a52f,232d2c
Ice Wyrm|peaks|7fc3d6,4f6fb0,eef4f5,e05f8a,1f2b4a
Witch Market|keep|6f3f7a,b57f3f,d9c6b3,6fc06a,231a2b
Holy Ember|ruins|e9ddc4,b8643a,7a6f6a,f6b02f,38291f
Wild Boar|forest|7a5238,a89a6a,4f6a55,d8453a,231f1c
Lotus Monk|bridge|e08a3c,8c3f52,f3dfc0,4fa08a,38242a
Deep Dwarf|cavern|3f5f8a,a87a3f,c9c6bd,f0622f,1b2130
Duskwood Archer|forest|5a5f86,7f9a72,cfc3b2,f29a4f,22243a
Silk Road|dunes|b03f5f,e0b45f,f2e3cf,3f7fa5,3b2030
Goblin Fair|mushrooms|7fa83f,c9652f,e8d9a5,8a4fa8,2b3322
Marble Hero|ruins|e6e3dc,a9b0b8,6f8fae,c9a02f,363b46
Blackthorn|keep|2f3a35,5f7566,a7ad9c,c02f5a,121917
Lava Forge|volcano|a33a24,4f4a50,d8a070,ffc23a,211a1c
Winter Court|keep|e3e9f0,5f7fb5,a9a3b5,d94a5f,26304a
Tidecaller|sea|2f9fa8,2f5f8a,d6e7d9,f2b65a,16293f
Heron Lake|bridge|8fa9b5,6f8a4f,e9ead9,d9603a,2b3a42
Old Dragon|volcano|8a3a2f,4f6f8a,d9bf8f,8fd05f,241b1b
Saffron Guard|banner|e8942f,37507a,f3e3c6,b02f3a,1e2438
Mourning Veil|banner|5f5a6f,a39bb0,ddd6d6,5fa59a,211e2a
Fox Spirit|mushrooms|d9692f,f2e6d6,8a9a6a,4f6fc0,33231f
Wicker Folk|ruins|b89558,6f7a42,e6dcb5,c8442f,32291c
Cobalt Lancer|banner|2a56a5,c3c9cf,8a6a45,f2c52f,161f38
Beetle Shrine|mushrooms|2f6f5f,6a4f8f,c9c79a,e59a2f,182b2b
Cherry Gate|bridge|e7a9b5,b8483f,f6ece4,4f8f7a,3f2a33
Wolf Pelt|peaks|6f6a66,a88f72,d6d3cb,4a8fc0,26252a
Gallows Hill|ruins|6a6b4f,94584a,cfc5a5,efb23a,25241f
Moth Queen|forest|c2a98a,7a6a8a,efe3cf,d84f6a,332b38
Blue Flame|cavern|6a4a3f,2f4f7a,bfae98,4fc8f0,1b1c27
Giant's Table|volcano|8a7f8f,5f7a7a,dccfc4,e8a33a,2c2833
Coral Princess|sea|ef9a80,4fa8a8,f7e6d2,7a4f9f,2b3a4f
Vineyard War|keep|6b2f55,8a9a4a,e2cfae,e07f3a,251a26
Amber Druid|forest|b87a2a,4f6f4a,ead6a0,7f5fb0,29261d
Tin Soldier|banner|a8352f,35507f,d9dbd8,d6a63f,1d1f2c
Frozen Crypt|cavern|6f93a5,8a8392,d5e2e2,7fe08a,222c3a
Scarab King|ruins|c9a24a,2f6f9a,efe0b8,b5433f,26273a
Mist Ferry|bridge|7f8f96,a8a9a0,55686a,f0b85f,20282d
Red Cap|mushrooms|a5283a,5f5348,cdbf9f,7fb04f,221a1d
Sapphire Mage|cavern|2f4fa8,7f9fd6,e0ddea,f0a03f,181b3a
Barley Field|dunes|e3c766,5f8f9a,f6efd8,a8402f,3a3020
Shadow Duke|keep|44344f,7f4a55,bca9a0,5fb5a5,18131d
Cinder Wolves|volcano|59504f,a8a099,7f3a30,f58f2f,1d1a1b
Lilac Healer|ruins|b59fd0,f1ebee,7f9f8a,e0a83f,373049
Oak Father|forest|6a7f35,7a5535,d3c88f,4f9fc0,23281a
Copper Coast|sea|b8703f,5f9f95,ead9bd,2f4f8f,2a2526
Gorgon|ruins|6f9f4f,a59f8f,e3dcc0,a82f6f,263026
Frost Dwarf|peaks|4f7f9f,c9a05a,e5ebea,b8382f,1e2a38
Ink Scholar|banner|33445f,d9c9a5,8f7f6f,d0502f,161a25
Velvet Blade|keep|8a2348,4a4a66,cdbfc6,d9b44a,1f1524
Marsh King|bridge|5f7f6f,4a4f3a,b9c0a0,c95fa0,1b231f
Sunrise Pilgrim|peaks|f0a56a,a85f7f,fbe7c9,4f8fb5,38294a
Dusty Crown|dunes|a8896a,6f4a55,e3d3b5,e0b92f,2b2224`, S: `
Neon Alley|city|3a2f6b,1f9bb5,8a8fb0,ff4f9a,14132a
Rust Fleet|ship|a8532a,5f6f78,cdb894,3fd0c4,2a2426
Deep Salvage|hall|2f6f78,8a7a5a,b9cfc9,f5a02f,14282f
Solar Clergy|planet|e8b23a,f2e8d2,9a3b26,3f7fd0,3a2620
Xeno Reef|cavern|2fa58f,d45f8a,f0d9a5,7a4fd0,1e2f45
Arctic Outpost|dunes|dfe8ec,7f96a8,4b5a68,e8702a,1f2a36
Toxic Refinery|city|6f7f2f,8b8f8a,4a4038,c9f03a,1e221c
Red Planet Patrol|dunes|b5482e,d9a070,5a6a74,5fd3e8,331d1f
Void Corsair|ship|2b3050,8a3550,9aa0ae,f2c23f,12121f
Clean Room|hall|eef0ec,9fb4bf,3f9fb0,e23b4e,34404a
Hazard Crew|hall|f0b41f,3d4046,a9a79c,2f8fd0,1c1c20
Synth Garden|planet|4fa05a,c4a3d9,e6e9cf,f0568a,22303a
Plasma Cult|hall|4a2f7a,7f7f95,c8b8e0,4ff0e0,1a1330
Jungle Drop|planet|3f6b3f,8a7a4a,b8c79a,e8542a,1b2a22
Dust Ronin|dunes|8a3030,c9b08a,4b4a55,57b5a5,241c20
Ice Moon|planet|8fc4dc,4a5f9a,e9f2f5,b04fd0,1f2648
Old Surplus|city|6b7048,a08f68,c9c4ad,c8402f,2a2c22
Magnetar|ship|2f5fc0,7a3fa0,b9c4e6,ffb03a,131633
Hive Market|city|b5702f,3f6f7a,d8c09a,e03f6f,2b2226
Ghost Signal|ship|6f8a92,b5c9c4,3f4c5c,8cff9a,172027
Crimson Armada|ship|a3202c,d6d3cc,5a5f6b,f0b73a,201a22
Coral Station|hall|ee8a72,f3dcc6,3f8f95,5f4bb0,3a2b3d
Lab Breach|hall|8fae9a,d9dccf,7a4f5f,d8f04a,27322f
Midnight Courier|city|22365f,5f7390,c2ccd6,ff6a3a,0f1526
Gold Standard|planet|b98a35,2f3a4a,e8dcbc,4fc0e0,1c1b22
Sandstorm Walker|dunes|c99f62,8f5a3a,e9d9b5,4a63c0,3a2a24
Ultraviolet|city|6a35b5,c04fb0,a9a3d8,d9f25a,1c1238
Graphite|hall|55595f,8d9196,c9cbc9,ff5a2a,1b1c1f
Tidal Engine|ship|1f7f9a,d0b37a,a9d3d6,f0503a,13293a
Last Light|planet|7a4f6f,d98a5f,f2d3a8,5fd6c0,2a1d33
Dome Colony|domes|d9dfe0,c0693f,7f9a9f,f2a82f,2b333c
Iron Walker|mech|5a5f63,b04a2a,c9c6b8,f0b83a,1d1f22
Ring Station|station|c6ccd2,5f78a0,8a7a8f,ffb02f,171c2e
Launch Window|launch|e9e6df,d0522f,7f8f9f,ffd23f,262b3a
Core Meltdown|reactor|6a7077,a8492f,c9c3b2,7dff6a,1b2022
Lilac Nebula|station|8f6fb5,d6a9c9,efe6f0,4fd0d0,241a3a
Dock Nine|ship|6f7f86,c98f3f,d9d9cc,e0433a,1f2629
Android Blue|mech|2f6fb5,dfe5ea,7f8a99,ff8f2f,182238
Fungus World|planet|7f8f4f,b5688a,e3d9b5,f0803a,262a2b
Coolant Leak|reactor|4f7f8f,8f9f9f,d3e0dc,3ff0c8,18262e
Salt Flats|domes|e6dcc8,a89a8a,5f7f8a,d9432f,342f30
Oil Rig|launch|4f4a42,b5822f,a8a290,f0552a,1a1918
Night Shift|city|2a3a52,7a5f4a,a8b0b5,ffc93f,11161f
Cherry Mech|mech|c42f45,f0e9e6,6a6f7f,3fc0d8,231a24
Moss Station|station|5f7f4a,b0a88a,dbe0cc,ee6a3a,1f2922
Quarantine|hall|e4e6d8,b8c03f,6f7f7f,e0392f,2a2f30
Cobalt Fleet|ship|2450a0,b5483f,dfe3e8,6fd0e8,111a33
Tangerine Racer|ship|f07a24,f1ece2,4f5f70,3fb5d0,23232b
Orchid Protocol|hall|a84f9a,5f5a8a,e3cfe3,7fe86a,221a33
Mars Farm|domes|a8482f,6f9a4f,e5c9a8,5fc0e8,2e1c1e
Bunker Seven|hall|737a5f,a59a80,4f5654,ffb52f,1f211d
Asteroid Miners|planet|6f6458,c28a3f,b9b3a8,4fd0ff,1d1b20
Chrome Saint|mech|b9c0c6,7f6a9a,eceef0,e0a82f,2a2938
Siren Deck|station|a32f35,4f5a68,cfd3d4,5fe0e8,1b1a22
Blue Giant|planet|3f78c8,a8cdea,efe9df,f0752f,141d3c
Poison Sky|dunes|a8b04a,6f7a5a,e6e6b8,c23f9a,2a2d24
Tundra Recon|mech|a8b5b5,5f6f6a,e6e9e4,e8b02f,262e30
Backup Power|reactor|2c5a4c,c08a3a,c4c9d2,ff4fa0,10191a
Rocket Candy|launch|e86f9a,f6eae6,7fb5c9,f6c23f,35284a
Terraformers|domes|6fae7a,b87a5a,eaf0e2,4f5fd0,22332f
Old Empire|ship|7f7350,b0a88a,4f5a5a,d9322f,211f1a
Signal Flare|dunes|4f6f5f,a87f9a,e3dccb,ff5f4a,1c2826
Deep Freeze|reactor|9fc8dc,5f83a8,eef4f6,ff9a3f,1c2c44
Violet Guard|mech|5f3f9a,b0a8bf,e2dee8,e8c83f,1d1630
Scrap Yard|city|8f6a4a,6a7a7a,c4b69a,f2d03f,26211e
Teal Division|mech|1f8080,c9b88f,6a6f72,ff6f4f,162628
Dust Storm|domes|c9925f,7f6a60,ecd9ba,3f8fb5,35251f
Starlight Casino|city|8a2f6f,d9a84a,cbb5d0,4fe8d8,1f1229
Hull Breach|hall|8f959a,c0502f,dedcd3,4fb8f0,202428
Binary Dawn|planet|e88f4a,7f4a7a,f8dfb5,ffef7a,28193a
Green Comet|station|4f9f7f,566a86,d5e3d6,d8ff5a,15222c
Relic Hunters|hall|a88550,5f4f45,ddcfac,4fa8c8,231d1b
Rebel Cell|launch|7f4a3a,8f9578,cfc6ac,f2a52f,262220
White Noise|station|eceded,a5a9ae,5f656f,3f7ff0,1d2026
Acid Rain|city|4f6f6f,8fa04f,c0c9b5,f0e63f,182222
Crater Lake|dunes|7f93a8,b5a58f,e5e3da,3fc08f,2b2c3a
Burnt Circuit|reactor|8a4528,c9a04f,d9cdb5,4fe0b0,221815
Polar Shuttle|launch|f0f2f0,8fa8bf,4a6a8f,e63f3f,1d293a
Shock Infantry|mech|d8c23f,4a5058,b0b0a5,d9432a,1c1e22
Coral Drift|ship|e87f6a,4f8f9a,f3e0cd,f5d04f,1f2c3a
Mutant Garden|domes|8a5fa8,7fa04f,e0d5e0,ff8f4f,28223a
Silent Running|ship|3f4a46,7a8a7f,b2b9a9,e8d04a,141a19
Pulse Engine|reactor|3a56a0,8f6fb0,c5d0e5,ff5fa0,151a36
Habitat Three|station|d8b98a,7f8f6f,f0e9d6,c9482f,2a2a28
Blast Doors|hall|c8822f,6f7378,d9d4c6,e02f2f,211f20
Alien Orchard|domes|d05f7f,5fa09a,f3dcd0,c0e04f,2c2238
Steel Rain|launch|5a6a7c,98a3ab,d8dcdc,ff8a2a,181d27
Gas Giant|planet|d9a87f,a85f4a,f3e4cb,7fa8ff,2b1e28
Patrol Craft|ship|4f8a5a,d6dacb,7f7f86,ffa02f,1a2824
Ion Storm|dunes|5f8f9f,7f6fc0,d5e3ea,f5e04a,1a2236
Medic Team|mech|f2f1ea,5fa88f,a8b0ab,e03a4a,263230
Rust Belt|launch|b0623a,8a8a85,dccdb0,5fc8d0,2b201d
Midnight Oil|reactor|262f4f,5f6f5f,a8a590,ffb84a,0f1220
Cyan Syndicate|city|1fa0b8,3a4870,b8d5dc,ff7a5a,111c2c
Parade Armor|mech|7a1f35,d0a84a,e9e0d0,4a8fd0,201219
Lunar Graveyard|dunes|9a9ca5,5f6070,dadbd8,a86ff0,202029
Hydroponics|hall|7fb85a,e9eddf,5f8f9f,f08ab5,233027
Spice Runner|city|c8642a,3f6a5a,ecc99a,d93f8f,22211f
Frontier Law|station|4a5f86,a5713f,ddd2ba,f2c83f,1a2030
Last Transmission|reactor|5f5870,a87f8a,d9cfd3,5fe0ff,1b1826`};
  const lab = h => Mix.toLab(Mix.toLinear(h)), NAMES = Object.entries(Data.COLORS).filter(([k, c]) => !c[2] && !/^glow|skin$/.test(k)).map(([, c]) => [c[0], lab(c[1])]);
  const nameOf = hex => { const t = lab(hex); return NAMES.map(([n, l]) => [n, Mix.difference(t, l)]).sort((a, b) => a[1] - b[1])[0][0]; };
  const CARDS = Object.entries(TEXT).flatMap(([deck, text]) => text.trim().split("\n").map((line, i) => { const [name, scene, hexes] = line.split("|");
    return {id: deck + String(i + 1).padStart(2, "0"), deck, name, scene, colors: hexes.split(",").map((h, n) => ({role: ROLES[n], hex: "#" + h, label: nameOf("#" + h)}))}; }));
  const byId = new Map(CARDS.map(c => [c.id, c]));

  // ---- scenes: flat shapes in the card's five colors, varied by the card's number ----
  function random(text) { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ h >>> 15, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; }
  const n1 = n => +n.toFixed(1), path = (d, fill, more = "") => `<path d="${d}" fill="${fill}"${more}/>`, disc = (x, y, r, fill, more = "") => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${fill}"${more}/>`, box = (x, y, w, h, fill) => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${fill}"/>`;
  // A ridge line across the picture, closed along the bottom.
  const ridge = (r, y, rough, steps) => { let d = `M0 200L0 ${n1(y + (r() - .5) * rough)}`; for (let i = 1; i <= steps; i++) d += `L${n1(300 * i / steps)} ${n1(y + (r() - .5) * rough * (i % 2 ? 2 : 1))}`; return d + "L300 200Z"; };
  const wave = (r, y, amp) => { const a = amp * (.6 + r() * .6); return `M0 200L0 ${n1(y)}Q75 ${n1(y - a)} 150 ${n1(y)}T300 ${n1(y)}L300 200Z`; };
  // c: dark, two middles from dark to light, light, accent.
  const SCENES = {
    peaks: (r, [d, m, n, l, a]) => box(0, 0, 300, 200, l) + disc(60 + r() * 180, 52, 24, a) + path(ridge(r, 96, 46, 7), n) + path(ridge(r, 128, 44, 6), m) + path(ridge(r, 164, 26, 9), d),
    forest: (r, [d, m, n, l, a]) => { const tree = (x, y, h, f) => path(`M${n1(x)} ${n1(y - h)}L${n1(x + h * .24)} ${n1(y - h * .45)}L${n1(x + h * .14)} ${n1(y - h * .45)}L${n1(x + h * .32)} ${y}L${n1(x - h * .32)} ${y}L${n1(x - h * .14)} ${n1(y - h * .45)}L${n1(x - h * .24)} ${n1(y - h * .45)}Z`, f); let s = box(0, 0, 300, 200, l) + disc(90 + r() * 120, 84, 26, a);
      for (const [y, h, f, k] of [[150, 84, n, 11], [172, 100, m, 8], [200, 118, d, 5]]) { for (let i = 0; i < k; i++) s += tree(300 * (i + .2 + r() * .6) / k, y, h * (.75 + r() * .4), f); s += box(0, y - 2, 300, 202 - y, f); } return s; },
    keep: (r, [d, m, n, l, a]) => { const x = 90 + r() * 60, lit = (px, py) => path(`M${n1(px - 4)} ${py + 12}L${n1(px - 4)} ${py + 4}Q${n1(px)} ${py - 4} ${n1(px + 4)} ${py + 4}L${n1(px + 4)} ${py + 12}Z`, a), tower = (tx, w, top, f) => box(tx, top, w, 200 - top, f) + [0, 1, 2].map(i => box(tx - 4 + i * (w + 8) * .4, top - 9, (w + 8) * .2, 10, f)).join("");
      return box(0, 0, 300, 200, n) + disc(40 + r() * 220, 46, 20, l) + path(ridge(r, 120, 30, 6), m) + tower(x, 42, 62, d) + tower(x + 52, 62, 104, d) + tower(x + 122, 30, 80, d) + path(`M${n1(x - 6)} 54L${n1(x + 21)} 16L${n1(x + 48)} 54Z`, a) + lit(x + 21, 84) + lit(x + 82, 128) + lit(x + 137, 102) + path(ridge(r, 180, 12, 8), d); },
    cavern: (r, [d, m, n, l, a]) => { let s = box(0, 0, 300, 200, m) + path(`M40 200Q20 60 150 34Q280 60 260 200Z`, n) + path(`M90 200Q84 96 150 74Q216 96 210 200Z`, l); const gem = (x, y, h, t, f) => `<g transform="translate(${n1(x)} ${y}) rotate(${n1(t)})">${path(`M-${n1(h * .16)} 0L-${n1(h * .16)} -${n1(h * .7)}L0 -${n1(h)}L${n1(h * .16)} -${n1(h * .7)}L${n1(h * .16)} 0Z`, f)}</g>`;
      for (const x of [110, 190]) for (let i = 0; i < 4; i++) s += gem(x + (r() - .5) * 46, 186, 34 + r() * 44, (i - 1.5) * 16, i % 2 ? a : m); s += path(ridge(r, 184, 14, 9), d); for (let i = 0; i < 9; i++) { const x = i * 36 + r() * 12, h = 24 + r() * 46; s += path(`M${n1(x - 20)} 0L${n1(x + 20)} 0L${n1(x)} ${n1(h)}Z`, d); } return s; },
    sea: (r, [d, m, n, l, a]) => { const x = 110 + r() * 80; return box(0, 0, 300, 200, l) + disc(x + (r() > .5 ? 76 : -76), 62, 22, a) + path(wave(r, 116, 14), n) + box(x - 2, 46, 4, 86, d) + path(`M${n1(x + 5)} 52Q${n1(x + 48)} 84 ${n1(x + 44)} 118L${n1(x + 5)} 118Z`, a) + path(`M${n1(x - 5)} 62Q${n1(x - 34)} 92 ${n1(x - 32)} 118L${n1(x - 5)} 118Z`, m) + path(`M${n1(x - 48)} 124L${n1(x + 58)} 124L${n1(x + 38)} 148L${n1(x - 32)} 148Z`, d) + path(wave(r, 146, 16), m) + path(wave(r, 172, 12), d); },
    dunes: (r, [d, m, n, l, a]) => { const x = 60 + r() * 150; return box(0, 0, 300, 200, l) + disc(60 + r() * 180, 50, 26, a) + path(wave(r, 112, 30), n) + [0, 26, 48].map((g, i) => path(`M${n1(x + g)} 142L${n1(x + g + 5)} ${100 + i * 12}L${n1(x + g + 11)} ${100 + i * 12}L${n1(x + g + 16)} 142Z`, d)).join("") + path(wave(r, 142, -26), m) + path(wave(r, 174, 18), d); },
    city: (r, [d, m, n, l, a]) => { let s = box(0, 0, 300, 200, m) + disc(60 + r() * 180, 62, 34, l); for (const [f, top, k] of [[n, 70, 9], [d, 100, 7]]) for (let i = 0; i < k; i++) { const w = 300 / k, h = top + r() * 52, x = i * w; s += box(x, h, w * (.72 + r() * .3), 200 - h, f); if (r() > .5) s += box(x + w * .3, h - 16, 3, 18, f); if (f === d) for (let j = 0; j < 7; j++) if (r() > .35) s += box(x + 5 + (j % 3) * w * .24, h + 9 + Math.floor(j / 3) * 20, 5, 9, a); } return s + box(0, 186, 300, 14, d) + box(0, 184, 300, 3, a); },
    planet: (r, [d, m, n, l, a]) => { const x = 110 + r() * 80; let s = box(0, 0, 300, 200, d); for (let i = 0; i < 34; i++) s += disc(r() * 300, r() * 150, .7 + r() * 1.3, l); return s + disc(x, 84, 56, n) + path(`M${n1(x - 52)} 64Q${n1(x)} 92 ${n1(x + 50)} 58L${n1(x + 55)} 76Q${n1(x)} 112 ${n1(x - 56)} 82Z`, l) + path(`M${n1(x + 30)} 36A56 56 0 0 1 ${n1(x - 20)} 136A70 70 0 0 0 ${n1(x + 30)} 36Z`, m) + `<ellipse cx="${n1(x)}" cy="88" rx="92" ry="17" fill="none" stroke="${a}" stroke-width="5" transform="rotate(-14 ${n1(x)} 88)" stroke-dasharray="172 92 400" stroke-dashoffset="-8"/>` + path(ridge(r, 172, 20, 7), m) + path(ridge(r, 188, 10, 9), n); },
    ship: (r, [d, m, n, l, a]) => { const y = 84 + r() * 24; let s = box(0, 0, 300, 200, d) + path(`M0 ${n1(150 - r() * 40)}Q90 60 170 110T300 40L300 120Q210 150 150 150T0 200Z`, m, ' opacity=".55"'); for (let i = 0; i < 40; i++) s += disc(r() * 300, r() * 200, .7 + r() * 1.3, l);
      return s + path(`M14 ${n1(y - 7)}L66 ${n1(y - 13)}L66 ${n1(y + 21)}L14 ${n1(y + 15)}Z`, a) + path(`M62 ${n1(y - 22)}L160 ${n1(y - 26)}L268 ${n1(y + 6)}L160 ${n1(y + 24)}L62 ${n1(y + 28)}Z`, n) + path(`M62 ${n1(y + 6)}L268 ${n1(y + 6)}L160 ${n1(y + 24)}L62 ${n1(y + 28)}Z`, m) + path(`M92 ${n1(y - 24)}L112 ${n1(y - 50)}L150 ${n1(y - 50)}L160 ${n1(y - 26)}Z`, l) + box(120, y - 44, 24, 7, a) + path(`M78 ${n1(y + 26)}L60 ${n1(y + 56)}L120 ${n1(y + 30)}Z`, l); },
    hall: (r, [d, m, n, l, a]) => { let s = box(0, 0, 300, 200, d); [[10, m], [46, n], [78, l]].forEach(([i, f]) => { s += path(`M${i} 200L${i} ${n1(20 + i * .5)}L${n1(i + 24)} ${n1(4 + i * .5)}L${n1(276 - i)} ${n1(4 + i * .5)}L${300 - i} ${n1(20 + i * .5)}L${300 - i} 200Z`, f) + path(`M${i + 16} 200L${i + 16} ${n1(30 + i * .5)}L${n1(i + 34)} ${n1(18 + i * .5)}L${n1(266 - i)} ${n1(18 + i * .5)}L${284 - i} ${n1(30 + i * .5)}L${284 - i} 200Z`, d); });
      const k = 10 + r() * 8; return s + disc(150, 112, 26 + k / 2, a) + disc(150, 112, 15 + k / 3, l) + path("M94 200L128 152L172 152L206 200Z", m) + box(147, 152, 6, 48, a) + path(`M136 156L140 128Q150 116 160 128L164 156Z`, d) + disc(150, 118, 7, d); },
    // ---- more fantasy places ----
    mushrooms: (r, [d, m, n, l, a]) => { const cap = (x, y, w, f, spot) => path(`M${n1(x - w * .14)} 200L${n1(x - w * .09)} ${n1(y)}L${n1(x + w * .09)} ${n1(y)}L${n1(x + w * .14)} 200Z`, l) + path(`M${n1(x - w / 2)} ${n1(y + 4)}Q${n1(x - w * .44)} ${n1(y - w * .5)} ${n1(x)} ${n1(y - w * .52)}Q${n1(x + w * .44)} ${n1(y - w * .5)} ${n1(x + w / 2)} ${n1(y + 4)}Q${n1(x)} ${n1(y + w * .12)} ${n1(x - w / 2)} ${n1(y + 4)}Z`, f) + [[-.24, -.16, .07], [.04, -.32, .09], [.27, -.13, .06]].map(([u, v, z]) => disc(x + u * w, y + v * w, z * w, spot)).join("");
      const x = 96 + r() * 30; return box(0, 0, 300, 200, n) + disc(150, 120, 104, m) + cap(x + 128, 116 + r() * 14, 74, m, l) + cap(x - 62, 138, 62, a, l) + cap(x + 40, 96 + r() * 10, 124, a, l) + cap(x - 10, 158, 46, d, a) + cap(x + 150, 164, 40, d, a) + path(ridge(r, 184, 12, 9), d); },
    bridge: (r, [d, m, n, l, a]) => { const x = 60 + r() * 180, y = 100 + r() * 12; return box(0, 0, 300, 200, l) + disc(x, 46, 22, a) + path(ridge(r, 84, 34, 7), n) + box(0, 138, 300, 62, m) + path(`M0 ${n1(y + 12)}Q150 ${n1(y - 30)} 300 ${n1(y + 12)}L300 170L262 170Q256 128 222 128Q190 128 186 170L114 170Q110 128 78 128Q44 128 38 170L0 170Z`, d) + [30, 90, 150, 210, 270].map(p => box(p - 2, y - 24 + Math.abs(p - 150) * .17, 4, 22, d) + disc(p, y - 26 + Math.abs(p - 150) * .17, 5, a)).join("") + [0, 1, 2, 3, 4].map(i => box(r() * 240, 172 + i * 5, 30 + r() * 40, 2, l)).join(""); },
    volcano: (r, [d, m, n, l, a]) => { const x = 120 + r() * 60; return box(0, 0, 300, 200, l) + [[-26, 22, 22], [8, 14, 28], [40, 26, 20], [64, 16, 14]].map(([u, y, z]) => disc(x + u, y, z + r() * 5, n)).join("") + path(`M${n1(x - 128)} 200L${n1(x - 26)} 62L${n1(x + 26)} 62L${n1(x + 128)} 200Z`, m) + path(`M${n1(x - 26)} 62L${n1(x + 26)} 62L${n1(x + 34)} 100L${n1(x + 16)} 92L${n1(x + 22)} 158L${n1(x + 4)} 112L${n1(x - 8)} 178L${n1(x - 14)} 96L${n1(x - 30)} 118Z`, a) + path(ridge(r, 168, 26, 8), d) + [0, 1, 2, 3, 4, 5].map(() => disc(x + (r() - .5) * 90, 20 + r() * 36, 1.6 + r() * 1.6, a)).join(""); },
    ruins: (r, [d, m, n, l, a]) => { const x = 90 + r() * 120; let s = box(0, 0, 300, 200, n) + disc(x, 92, 62, l) + disc(x, 92, 34, a) + path(wave(r, 148, 20), m); for (let i = 0; i < 6; i++) { const px = 18 + i * 49 + r() * 10, h = 54 + r() * 62, t = r() * 12; s += path(`M${n1(px)} 180L${n1(px)} ${n1(172 - h)}L${n1(px + 10)} ${n1(172 - h - t)}L${n1(px + 22)} ${n1(176 - h)}L${n1(px + 22)} 180Z`, d) + box(px - 4, 168, 30, 8, d); } return s + path(ridge(r, 178, 10, 8), d); },
    banner: (r, [d, m, n, l, a]) => { const k = Math.floor(r() * 4), f = [disc(150, 88, 26, a) + disc(150, 88, 13, l), path("M150 54L180 88L150 122L120 88Z", a) + path("M150 72L164 88L150 104L136 88Z", l), path("M114 104L150 66L186 104L186 122L150 84L114 122Z", a) + disc(150, 50, 9, a), box(140, 46, 20, 84, a) + box(112, 72, 76, 20, a)][k], split = r() > .5 ? path("M104 24L150 24L150 172L104 150Z", n) : path("M104 24L196 24L196 62L104 62Z", n);
      return box(0, 0, 300, 200, n) + [0, 1, 2, 3, 4].map(i => path(`M150 90L${i * 75 - 30} 0L${i * 75 + 10} 0Z`, l) + path(`M150 110L${i * 75 - 30} 200L${i * 75 + 10} 200Z`, l)).join("") + path("M96 16L204 16L204 156L150 186L96 156Z", d) + path("M104 24L196 24L196 150L150 174L104 150Z", m) + split + f + [34, 266].map(x => box(x - 2, 10, 4, 190, d) + path(`M${x - 18} 26L${x + 18} 26L${x + 18} 110L${x} 94L${x - 18} 110Z`, a) + box(x - 22, 20, 44, 6, d)).join(""); },
    // ---- more sci-fi places ----
    domes: (r, [d, m, n, l, a]) => { const dome = (x, y, w, f) => path(`M${n1(x - w)} ${y}A${w} ${w} 0 0 1 ${n1(x + w)} ${y}Z`, f) + path(`M${n1(x - w * .62)} ${n1(y - w * .28)}A${n1(w * .7)} ${n1(w * .7)} 0 0 1 ${n1(x - w * .1)} ${n1(y - w * .76)}L${n1(x - w * .1)} ${n1(y - w * .58)}A${n1(w * .56)} ${n1(w * .56)} 0 0 0 ${n1(x - w * .44)} ${n1(y - w * .28)}Z`, l) + box(x - w - 4, y - 3, w * 2 + 8, 9, d), x = 110 + r() * 80; return box(0, 0, 300, 200, l) + disc(44 + r() * 50, 44, 15, a) + path(ridge(r, 104, 36, 7), n) + dome(x - 86, 146, 32, n) + dome(x + 88, 148, 38, m) + dome(x, 152, 56, m) + box(x - 9, 128, 18, 24, d) + box(x - 5, 132, 10, 20, a) + box(x + 62, 62, 4, 88, d) + disc(x + 64, 60, 5, a) + path(ridge(r, 164, 12, 8), d); },
    mech: (r, [d, m, n, l, a]) => { const x = 130 + r() * 40, leg = s => path(`M${n1(x + s * 16)} 112L${n1(x + s * 44)} 134L${n1(x + s * 34)} 180L${n1(x + s * 52)} 186L${n1(x + s * 14)} 186L${n1(x + s * 24)} 138L${n1(x + s * 4)} 122Z`, d), arm = s => box(x + (s > 0 ? 42 : -62), 72, 20, 34, d) + box(x + (s > 0 ? 47 : -57), 102, 10, 34, n) + box(x + (s > 0 ? 49 : -55), 134, 6, 8, a);
      return box(0, 0, 300, 200, l) + disc(x + (r() > .5 ? 70 : -70), 66, 38, n) + path(ridge(r, 138, 30, 7), n) + leg(-1) + leg(1) + arm(-1) + arm(1) + path(`M${n1(x - 42)} 62L${n1(x - 26)} 46L${n1(x + 26)} 46L${n1(x + 42)} 62L${n1(x + 34)} 112L${n1(x - 34)} 112Z`, m) + path(`M${n1(x - 20)} 34L${n1(x + 20)} 34L${n1(x + 26)} 52L${n1(x - 26)} 52Z`, d) + box(x - 14, 40, 28, 6, a) + box(x - 22, 72, 44, 8, d) + box(x - 22, 86, 18, 14, l) + box(x + 28, 20, 3, 30, d) + path(ridge(r, 184, 8, 9), d); },
    station: (r, [d, m, n, l, a]) => { const x = 120 + r() * 60, t = n1(r() * 40 - 20); let s = box(0, 0, 300, 200, d); for (let i = 0; i < 36; i++) s += disc(r() * 300, r() * 200, .7 + r() * 1.3, l); s += path(`M0 200L0 176Q150 ${n1(128 + r() * 16)} 300 176L300 200Z`, m); const ring = (rad, w, f) => `<circle cx="0" cy="0" r="${rad}" fill="none" stroke="${f}" stroke-width="${w}"/>`;
      return s + `<g transform="translate(${n1(x)} 92) rotate(${t})">${box(-62, -5, 124, 10, n) + box(-5, -62, 10, 124, n) + ring(64, 15, n) + ring(64, 5, l) + [0, 60, 120, 180, 240, 300].map(g => `<g transform="rotate(${g})">${box(-6, -68, 12, 7, a)}</g>`).join("") + disc(0, 0, 23, m) + disc(0, 0, 15, l) + disc(0, 0, 7, a) + box(-112, -11, 40, 22, m) + box(72, -11, 40, 22, m) + box(-94, -11, 3, 22, d) + box(91, -11, 3, 22, d)}</g>`; },
    reactor: (r, [d, m, n, l, a]) => { let s = box(0, 0, 300, 200, d); for (const x of [8, 40, 240, 272]) s += box(x, 0, 20, 200, m) + box(x + 3, 0, 4, 200, n) + box(x - 3, 30 + r() * 120, 26, 10, n); s += path("M78 200L96 168L204 168L222 200Z", m) + path("M78 0L96 28L204 28L222 0Z", m) + box(106, 28, 88, 140, n) + box(118, 34, 64, 128, d) + box(132, 34, 36, 128, a) + box(143, 34, 14, 128, l); for (let i = 0; i < 4; i++) s += box(100, 46 + i * 31 + r() * 4, 100, 8, m); return s + [0, 1, 2].map(i => disc(70, 66 + i * 30, 4, r() > .4 ? a : l) + disc(230, 66 + i * 30, 4, r() > .4 ? a : l)).join(""); },
    launch: (r, [d, m, n, l, a]) => { const x = 120 + r() * 50; return box(0, 0, 300, 200, n) + disc(x + (r() > .5 ? 96 : -76), 50, 17, l) + path(ridge(r, 128, 34, 7), m) + [0, 1, 2, 3, 4, 5].map(i => box(x + 42, 34 + i * 23, 30, 4, d)).join("") + box(x + 42, 26, 5, 150, d) + box(x + 67, 26, 5, 150, d) + box(x + 16, 62, 28, 4, d) + path(`M${n1(x - 18)} 146L${n1(x)} 192L${n1(x + 18)} 146Z`, a) + path(`M${n1(x - 20)} 112L${n1(x - 42)} 154L${n1(x - 18)} 146ZM${n1(x + 20)} 112L${n1(x + 42)} 154L${n1(x + 18)} 146Z`, d) + path(`M${n1(x)} 12Q${n1(x + 24)} 40 ${n1(x + 20)} 146L${n1(x - 20)} 146Q${n1(x - 24)} 40 ${n1(x)} 12Z`, l) + path(`M${n1(x)} 12Q${n1(x + 13)} 27 ${n1(x + 17)} 48L${n1(x - 17)} 48Q${n1(x - 13)} 27 ${n1(x)} 12Z`, a) + disc(x, 72, 8, d) + box(x - 20, 124, 40, 9, m) + [-60, -30, 0, 30, 60].map(u => disc(x + u, 190 + r() * 6, 18, l)).join("") + box(0, 192, 300, 8, d); }
  };
  const drawn = new Map(), art = card => drawn.get(card.id) || drawn.set(card.id, picture(card)).get(card.id);
  function picture(card) {
    const [a] = card.colors.slice(3, 4), rest = card.colors.filter(c => c !== a).map(c => c.hex).sort((x, y) => lab(x)[0] - lab(y)[0]);
    return `<svg class="paint-art" viewBox="0 0 300 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${SCENES[card.scene](random(card.id + card.name), [...rest, a.hex])}</svg>`;
  }
  // ---- finding a card by its main color ----
  const TONES = {any: "Any main color", red: "Red and pink", orange: "Orange and brown", yellow: "Yellow, gold and tan", green: "Green", blue: "Blue and teal", purple: "Purple", light: "White and pale", grey: "Grey and black"};
  function tone(hex) {
    const [L, a, b] = lab(hex), c = Math.hypot(a, b), h = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
    if (c < 11) return L > 72 ? "light" : "grey"; if (L > 84 && c < 22) return "light";
    return h < 38 || h >= 335 ? "red" : h < 72 ? "orange" : h < 98 ? "yellow" : h < 185 ? "green" : h < 292 ? "blue" : "purple";
  }
  for (const c of CARDS) c.tone = tone(c.colors[0].hex);
  // ---- drawing: no card comes up twice until the whole pile has been seen ----
  function pile(pick = Math.random) {
    let left = [], from = "";
    return function next(cards, last) {
      const key = cards.map(c => c.id).join(); if (key !== from) { from = key; left = []; }
      if (!left.length) { left = cards.slice(); if (left.length > 1) left = left.filter(c => c.id !== last); }
      return left.length ? left.splice(Math.floor(pick() * left.length), 1)[0] : null;
    };
  }
  // Where a card's colors go on each figure.
  const WEAR = {knight: {armor: 0, cloak: 1, shield: 2, tabard: 3, leather: 4}, brute: {skin: 0, armor: 1, cloth: 2, metal: 3, leather: 4}};
  const dress = (figure, card, start) => ({...start, ...Object.fromEntries(Object.entries(WEAR[figure]).map(([area, i]) => [area, card.colors[i].hex]))});
  const MAKERS = ["Pro Acryl", "Citadel", "Vallejo", "Army Painter", "AK", "Two Thin Coats", "P3", "Scale75", "Reaper"];
  const ofMaker = (list, maker) => list.filter(p => p.kind === "paint" && (p.brand === maker || p.brand.startsWith(maker + " ")));
  const WHICH = {all: "Both decks", F: "Fantasy", S: "Sci-fi", kept: "Cards I kept"};
  function mount(el, ctx) {
    const {esc, log} = ctx, next = pile();
    let now = CARDS[0].id, which = "all", tint = "any", maker = "Pro Acryl", mixing = -1, matches = [], turned = false, gridOf = null, upTo = PAGE;
    try { const k = JSON.parse(ctx.load(KEY)); if (byId.has(k?.now)) now = k.now; if (WHICH[k?.which]) which = k.which; if (MAKERS.includes(k?.maker)) maker = k.maker; } catch { /* nothing kept */ }
    const keep = () => ctx.save(KEY, JSON.stringify({now, which, maker}));
    const rows = id => log.list("card").filter(r => r.card === id), kept = () => new Set(log.list("card").map(r => r.card));
    const shown = () => { const k = which === "kept" ? kept() : null; return CARDS.filter(c => (which === "all" || c.deck === which || k?.has(c.id)) && (tint === "any" || c.tone === tint)); };
    const strip = c => `<div class="paint-bands" aria-hidden="true">${c.colors.map((x, i) => `<i style="background:${x.hex};flex:${[5, 3, 2, 1, 2][i]}"></i>`).join("")}</div>`;
    function face(c) {
      const owned = ctx.shelf.owned(), plans = c.colors.map(x => Armies.plan(x, owned)), near = plans.filter(p => p.have && /close|near/.test(p.match || "")).length, mine = rows(c.id).length > 0;
      return `<article class="card paint-card-now${turned ? " is-new" : ""}" aria-label="${esc(c.name)}"><div class="paint-card-front">${art(c)}${strip(c)}<div class="paint-mix-top"><h3 tabindex="-1" data-key="card">${esc(c.name)}</h3><span class="paint-tag">${c.id} · ${c.deck === "F" ? "Fantasy" : "Sci-fi"}</span></div></div>
        <div><p class="src">${near === 5 ? "You can get near all five colors with what you own." : `You can get near ${near} of the 5 colors with what you own.`}</p>
        <ul class="paint-names">${c.colors.map((x, i) => `<li><i style="background:${x.hex}"></i><span><b>${x.role}: ${x.label.toLowerCase()} <code>${x.hex}</code></b><span class="src">${esc(plans[i].text)}${plans[i].match ? " · " + plans[i].match.toLowerCase() : ""}</span>${matches[i] ? `<span class="src">${esc(maker)} bottle: ${esc(matches[i].name)}${matches[i].number ? " " + esc(matches[i].number) : ""} · ${matches[i].match.toLowerCase()}</span>` : ""}</span><button type="button" class="lnk" data-c-mix="${i}" data-key="c-mix-${i}" aria-expanded="${mixing === i}" aria-label="How to mix the ${x.role.toLowerCase()} color">Mix</button></li>`).join("")}</ul>
        <div class="paint-bar"><button type="button" class="paint-btn" data-c-keep data-key="keep" aria-pressed="${mine}">${mine ? "Kept" : "Keep this card"}</button><button type="button" class="paint-btn" data-c-try="knight">Try on knight</button><button type="button" class="paint-btn" data-c-try="brute">Try on brute</button></div>
        <div class="paint-bar"><label for="paint-maker">Bottle matches from<select id="paint-maker">${MAKERS.map(m => `<option${m === maker ? " selected" : ""}>${m}</option>`).join("")}</select></label></div></div>
        ${mixing >= 0 ? `<div class="paint-mix"><div class="paint-mix-top"><h4>${esc(c.name)}: ${c.colors[mixing].role.toLowerCase()}</h4><button type="button" class="lnk" data-c-close>Close</button></div>${ctx.ways({hex: c.colors[mixing].hex, name: `${c.name}: ${c.colors[mixing].role}`})}</div>` : ""}</article>`;
    }
    function draw(key) {
      const list = shown(), page = list.slice(0, upTo), k = kept(), old = el.querySelector(".paint-hand-of"), sig = page.map(c => c.id + k.has(c.id)).join();
      el.innerHTML = `<div class="paint-bar"><button type="button" class="paint-btn paint-draw" data-c-draw data-key="draw"${list.length ? "" : " disabled"}>Draw a card</button><label for="paint-which">From<select id="paint-which">${Object.entries(WHICH).map(([v, t]) => `<option value="${v}"${v === which ? " selected" : ""}>${t}</option>`).join("")}</select></label><label for="paint-tint">Main color<select id="paint-tint">${Object.entries(TONES).map(([v, t]) => `<option value="${v}"${v === tint ? " selected" : ""}>${t}</option>`).join("")}</select></label></div>
        <p role="status" id="paint-card-msg"></p>${face(byId.get(now))}
        <h3 class="paint-browse">${WHICH[which]} · ${list.length} ${list.length === 1 ? "card" : "cards"}</h3>${list.length ? "" : which === "kept" && !k.size ? '<p>No cards kept yet. Draw one you like and choose <b>Keep this card</b>.</p>' : "<p>No cards here have that main color. Choose another color or deck.</p>"}
        <div class="paint-hand-of">${old && sig === gridOf ? "" : page.map(c => `<button type="button" data-c-show="${c.id}" data-key="show-${c.id}" aria-pressed="${c.id === now}" aria-label="${c.id}, ${esc(c.name)}${k.has(c.id) ? ", kept" : ""}">${art(c)}${strip(c)}<span><b>${esc(c.name)}</b><span class="src">${c.id}${k.has(c.id) ? " · kept" : ""}</span></span></button>`).join("")}</div>${list.length > upTo ? `<div class="paint-bar"><button type="button" class="paint-btn" data-c-more>Show ${Math.min(PAGE, list.length - upTo)} more</button></div>` : ""}
        <p class="note">Use the main color on the largest areas and save the accent for small, important ones, such as eyes, gems or one weapon. These palettes were chosen by eye and checked for light and dark contrast. They have not been tested on painted models. Bottle matches are by published color values.</p>`;
      // The same grid goes back in place, so drawing a card does not redraw two hundred pictures.
      if (old && sig === gridOf) { el.querySelector(".paint-hand-of").replaceWith(old); old.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.cShow === now)); } gridOf = sig;
      turned = false; if (key) [...el.querySelectorAll("[data-key]")].find(x => x.dataset.key === key)?.focus({preventScroll: true});
    }
    const held = () => el.contains(root.document.activeElement) ? root.document.activeElement.dataset.key || root.document.activeElement.id : "";
    // Bottle matches need the full list, which loads on first use of this tab.
    let turn = 0, here = false;
    async function match() {
      const my = ++turn, id = now, m = maker; matches = []; if (!here || !await ctx.loadList() || my !== turn) return;
      const list = ofMaker([...ctx.catalog.values()], m); matches = byId.get(id).colors.map(c => Mix.nearest(c.hex, list, 1)[0]); redraw();
    }
    const redraw = () => { const h = held(); draw(h); if (/^paint-/.test(h)) el.querySelector("#" + h)?.focus({preventScroll: true}); };
    const go = (id, key) => { now = id; mixing = -1; matches = []; turned = true; keep(); draw(key); match(); };
    el.addEventListener("change", e => { if (e.target.id === "paint-tint") { tint = e.target.value; upTo = PAGE; redraw(); } else if (e.target.id === "paint-which") { which = e.target.value; upTo = PAGE; keep(); redraw(); } else if (e.target.id === "paint-maker") { maker = e.target.value; keep(); match(); } });
    el.addEventListener("click", e => {
      const d = e.target.closest("button")?.dataset; if (!d) return; const c = byId.get(now);
      if (d.cDraw !== undefined) { const n = next(shown(), now); if (n) { go(n.id, "draw"); el.querySelector("#paint-card-msg").textContent = `Drew ${n.name}.`; } }
      else if (d.cMore !== undefined) { const first = shown()[upTo].id; upTo += PAGE; draw("show-" + first); }
      else if (d.cShow) { go(d.cShow, "card"); el.querySelector(".paint-card-now").scrollIntoView?.({block: "start"}); }
      else if (d.cKeep !== undefined) { const r = rows(now); if (r.length) r.forEach(x => log.remove(x.id)); else log.add("card", {card: now}); draw("keep"); }
      else if (d.cTry) ctx.tryOn?.(d.cTry, start => dress(d.cTry, c, start), c.colors.map(x => [`${c.name}: ${x.role.toLowerCase()}`, x.hex]));
      else if (d.cMix) { mixing = mixing === +d.cMix ? -1 : +d.cMix; draw(d.key); if (mixing >= 0) el.querySelector(".paint-mix").scrollIntoView?.({block: "nearest"}); }
      else if (d.cClose !== undefined) { const k = "c-mix-" + mixing; mixing = -1; draw(k); }
    });
    // The tab is drawn when it is first opened, so the pictures do not slow the rest of the page.
    return {shown(tab) { const was = here; here = tab === "cards"; if (here) { if (!was) draw(); if (!matches.length) match(); } }, update: () => { if (here) redraw(); }, logged: () => { if (here) redraw(); }};
  }
  const api = {KEY, CARDS, SCENES, TONES, MAKERS, art, pile, dress, ofMaker, mount};
  if (node) module.exports = api; else root.WHPaintCards = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
