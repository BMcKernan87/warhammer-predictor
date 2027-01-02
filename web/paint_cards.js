/* Card deck: 260 five-color palettes to draw at random or browse, each with a small scene drawn from its own
 * colors. The palettes, names and scenes were made for this page. Every card is worked out in the person's own
 * paints, matched to bottles of a chosen brand, and ready to try on a figure. Exposes WHPaintCards. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const Mix = node ? require("./paint_mix.js") : root.WHPaintMix, Data = node ? require("./paint_armies_data.js") : root.WHPaintArmiesData, Armies = node ? require("./paint_armies.js") : root.WHPaintArmies;
  const PAGE = 48, KEY = "wh-paint-cards-v1", ROLES = ["Main", "Second", "Third", "Accent", "Dark"], DECKS = {F: "Fantasy", S: "Sci-fi", W: "Wild"};
  // name | scene | main, second, third, accent, dark. A wild card names the rule it breaks (see WILD) and its last color need not be dark. Order is fixed, so add new cards at the end: a kept card is remembered by its number.
  const TEXT = {F: `
Mossy Shrine|forest|5f7d3a,8a8f86,c9b98a,d9542b,26342a
Dragon's Hoard|cavern|c0262f,e0a02a,f3d9a0,00b09a,62304a
Frost Witch|peaks|a9cfe0,5b7fa6,ece8f2,b5306a,27304d
Swamp Lantern|forest|55683a,7c6a45,a9b98a,f2b53a,20302e
Royal Hunt|keep|2c5a3c,7a3b22,d8c292,c3262e,1d2420
Moonlit Thief|keep|34406b,6d6f86,a7b4d0,e8c65a,16182a
Ember Priest|cavern|d4551f,6b2430,e9cf9c,5aa7b5,241a20
Mermaid's Bargain|sea|1f9a96,f0787a,8fd0b5,f2c84a,2f4fa0
Old Battlefield|peaks|7b6a55,9b9a8c,d3c4a6,9e2b25,332c28
Fey Court|forest|9a5fc8,6fc080,f3b8d0,f2d24b,3f4a90
Grave Garden|forest|5d7a74,8f86a3,cfd3bf,b7d93f,25282f
Harvest Moon|peaks|d97a28,5a62b0,f0d48a,b0384a,5a3a5a
Salt and Iron|sea|4c6a80,8b7a6a,d5dcd6,cf5a2a,1c2a36
Gilded Saint|keep|ece3cc,c79a3a,8d2f3c,3f78b8,3c2f2a
Thornwood|forest|6a3f4f,4f6b45,b89f7c,e6456a,1f2422
Desert Caravan|dunes|d49a55,2f7f8c,f0dcb0,b8322f,4b2f2a
Storm Giant|peaks|3f7fc0,8fc4d8,8a5fb0,f6d44f,384a7a
Alchemist|cavern|8aa830,b8562f,e8cf95,a83fa0,3f5a48
Crow Court|keep|3b3d49,6f5a78,b9b2b5,d13a3a,17161c
Spring Knight|keep|7fbf45,f3ecd0,3f8fd0,f08a3c,3a6a4a
Basilisk|dunes|4f8f6a,c7b45a,8a5a3c,e2433a,1f302c
Candle Library|keep|8a5a33,5b2f3f,e2c893,f6a63a,2a1d22
Kraken Hunters|sea|2a68a8,d0602f,d8cda0,4fc8b5,453a68
Winter Wolf|peaks|8797a6,d9e2e6,5a4b44,c98a2b,2b3340
Blood Orchard|forest|b02540,6f9a48,f0c49a,f2a93b,5f3048
Jade Temple|keep|2fa87a,e8d4a0,c0402c,f0b83a,2a5568
Nightshade|cavern|6a45b0,129a70,c0aee0,e7e04f,4a3060
Copper Golem|cavern|b5683a,4fa08f,7d5240,f4e0a8,2d2624
Autumn Duel|forest|c8472a,e0a83c,f2d8a8,1f80d0,6a3f38
Pearl Diver|sea|6fb3c8,f0e6dc,3f6f9a,f07a5a,1f3550
Toadstool Ring|mushrooms|c8383c,f2e6cc,7aa83a,2f9fe8,5a4468
Bridge Troll|bridge|6f8a6a,8a6f58,c9cdb8,e07a2f,26302f
Ash Mountain|volcano|4b4547,8d4a35,b7a79a,ff7a24,1c191c
Standing Stones|ruins|8f9a8c,5b7a4a,d9d5bb,7a4fb5,2c332f
Lion Banner|banner|c8962b,8c1f2c,f0e2bf,2f6fa8,2b1c1c
Rose Order|banner|e08aa5,f5e8e0,5f9a6a,b81f50,5f4a78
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
Highland Clan|peaks|4f8a50,9a62b0,d0d0a0,e8b030,384f6a
Ice Wyrm|peaks|7fc3d6,4f6fb0,eef4f5,e05f8a,1f2b4a
Witch Market|keep|8a45a0,d08a38,e8c8b0,5fc86a,4a3f70
Holy Ember|ruins|e9ddc4,b8643a,7a6f6a,f6b02f,38291f
Wild Boar|forest|7a5238,a89a6a,4f6a55,d8453a,231f1c
Lotus Monk|bridge|e08a3c,8c3f52,f3dfc0,4fa08a,38242a
Deep Dwarf|cavern|3f5f8a,a87a3f,c9c6bd,f0622f,1b2130
Duskwood Archer|forest|5a5f86,7f9a72,cfc3b2,f29a4f,22243a
Silk Road|dunes|b03f5f,e0b45f,f2e3cf,3f7fa5,3b2030
Goblin Fair|mushrooms|86b83a,e04a6a,f0dca0,8f4fb8,3a5f58
Marble Hero|ruins|e6e3dc,a9b0b8,6f8fae,c9a02f,363b46
Blackthorn|keep|2f3a35,5f7566,a7ad9c,c02f5a,121917
Lava Forge|volcano|a33a24,4f4a50,d8a070,ffc23a,211a1c
Winter Court|keep|e3e9f0,5f7fb5,a9a3b5,d94a5f,26304a
Tidecaller|sea|2f9fa8,2f5f8a,d6e7d9,f2b65a,16293f
Heron Lake|bridge|8fa9b5,6f8a4f,e9ead9,d9603a,2b3a42
Old Dragon|volcano|8a3a2f,4f6f8a,d9bf8f,8fd05f,241b1b
Saffron Guard|banner|e8942f,37507a,f3e3c6,b02f3a,1e2438
Mourning Veil|banner|5f5a6f,a39bb0,ddd6d6,5fa59a,211e2a
Fox Spirit|mushrooms|e07028,f5e6d0,7fa05a,4068c8,6a3848
Wicker Folk|ruins|b89558,6f7a42,e6dcb5,c8442f,32291c
Cobalt Lancer|banner|2a56a5,c3c9cf,8a6a45,f2c52f,161f38
Beetle Shrine|mushrooms|2f6f5f,6a4f8f,c9c79a,e59a2f,182b2b
Cherry Gate|bridge|f58ab0,c8403f,f8ece0,18a878,5a4a80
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
Sunrise Pilgrim|peaks|f5a060,b85a90,fde5bd,3f8fc8,54407a
Dusty Crown|dunes|a8896a,6f4a55,e3d3b5,e0b92f,2b2224`, S: `
Neon Alley|city|3a2f6b,1f9bb5,8a8fb0,ff4f9a,14132a
Rust Fleet|ship|a8532a,5f6f78,cdb894,3fd0c4,2a2426
Deep Salvage|hall|109a70,d09030,b5dcd5,f0622f,3a4a70
Solar Clergy|planet|f0b838,f5ead0,b8402c,3f7fd0,6a3f58
Xeno Reef|cavern|22aa98,e0608f,f5dca8,7a4fd0,2f4f78
Arctic Outpost|dunes|dfe8ec,7f96a8,4b5a68,e8702a,1f2a36
Toxic Refinery|city|8aa02c,c86a35,d8dcc0,c0409a,4a5340
Red Planet Patrol|dunes|b5482e,d9a070,5a6a74,5fd3e8,331d1f
Void Corsair|ship|2b3050,8a3550,9aa0ae,f2c23f,12121f
Clean Room|hall|eef0ec,9fb4bf,3f9fb0,e23b4e,34404a
Hazard Crew|hall|f0b41f,3d4046,a9a79c,2f8fd0,1c1c20
Synth Garden|planet|4fa05a,c4a3d9,e6e9cf,f0568a,22303a
Plasma Cult|hall|4a2f7a,7f7f95,c8b8e0,4ff0e0,1a1330
Jungle Drop|planet|45904a,c89a3a,cfe0a8,e8542a,3f5068
Dust Ronin|dunes|8a3030,c9b08a,4b4a55,57b5a5,241c20
Ice Moon|planet|7fcbe8,4f6cc0,edf5f7,c050d0,45407a
Old Surplus|city|6b7048,a08f68,c9c4ad,c8402f,2a2c22
Magnetar|ship|2f5fc0,7a3fa0,b9c4e6,ffb03a,131633
Hive Market|city|d0803a,1f80c0,f0d8a8,e03f6f,574068
Ghost Signal|ship|6f8a92,b5c9c4,3f4c5c,8cff9a,172027
Crimson Armada|ship|c02832,e8e0d4,3f72b0,f0b73a,5a3048
Coral Station|hall|f08a70,f7e2cc,08a888,6a50c0,5a3f62
Lab Breach|hall|6fb88a,ecebd8,a04878,d0e840,3f5a68
Midnight Courier|city|22365f,5f7390,c2ccd6,ff6a3a,0f1526
Gold Standard|planet|b98a35,2f3a4a,e8dcbc,4fc0e0,1c1b22
Sandstorm Walker|dunes|c99f62,8f5a3a,e9d9b5,4a63c0,3a2a24
Ultraviolet|city|6a35b5,c04fb0,a9a3d8,d9f25a,1c1238
Graphite|hall|55595f,8d9196,c9cbc9,ff5a2a,1b1c1f
Tidal Engine|ship|1888d0,e0b868,a9dcdc,f0503a,3a4a80
Last Light|planet|9a4f88,e8955a,f8d8a8,45cdb8,4a3a70
Dome Colony|domes|d9e4e8,d0703a,2890d8,f2b02f,5f4558
Iron Walker|mech|5a5f63,b04a2a,c9c6b8,f0b83a,1d1f22
Ring Station|station|c6ccd2,5f78a0,8a7a8f,ffb02f,171c2e
Launch Window|launch|f0eadc,dc5428,4488c0,ffd23f,4f4260
Core Meltdown|reactor|6a7077,a8492f,c9c3b2,7dff6a,1b2022
Lilac Nebula|station|9a6fc8,e8a0c8,f3e8f5,3fc8d0,4a4288
Dock Nine|ship|6f7f86,c98f3f,d9d9cc,e0433a,1f2629
Android Blue|mech|2f6fb5,dfe5ea,7f8a99,ff8f2f,182238
Fungus World|planet|8aa03c,c85f90,f0e0b0,f0803a,4f4a60
Coolant Leak|reactor|4f7f8f,8f9f9f,d3e0dc,3ff0c8,18262e
Salt Flats|domes|e6dcc8,a89a8a,5f7f8a,d9432f,342f30
Oil Rig|launch|4f4a42,b5822f,a8a290,f0552a,1a1918
Night Shift|city|2a3a52,7a5f4a,a8b0b5,ffc93f,11161f
Cherry Mech|mech|c42f45,f0e9e6,6a6f7f,3fc0d8,231a24
Moss Station|station|5f7f4a,b0a88a,dbe0cc,ee6a3a,1f2922
Quarantine|hall|e4e6d8,b8c03f,6f7f7f,e0392f,2a2f30
Cobalt Fleet|ship|2450a0,b5483f,dfe3e8,6fd0e8,111a33
Tangerine Racer|ship|f07a24,f5ecd8,3f78b8,2fc0a8,5a4060
Orchid Protocol|hall|a84f9a,5f5a8a,e3cfe3,7fe86a,221a33
Mars Farm|domes|c0502c,6fa848,f3d0a0,4fb8e8,5a3a4a
Bunker Seven|hall|737a5f,a59a80,4f5654,ffb52f,1f211d
Asteroid Miners|planet|6f6458,c28a3f,b9b3a8,4fd0ff,1d1b20
Chrome Saint|mech|b9c0c6,7f6a9a,eceef0,e0a82f,2a2938
Siren Deck|station|a32f35,4f5a68,cfd3d4,5fe0e8,1b1a22
Blue Giant|planet|3f78c8,a8cdea,efe9df,f0752f,141d3c
Poison Sky|dunes|a8b04a,6f7a5a,e6e6b8,c23f9a,2a2d24
Tundra Recon|mech|a8b5b5,5f6f6a,e6e9e4,e8b02f,262e30
Backup Power|reactor|2c5a4c,c08a3a,c4c9d2,ff4fa0,10191a
Rocket Candy|launch|e86f9a,f6eae6,7fb5c9,f6c23f,35284a
Terraformers|domes|5fb878,d08a50,eef2de,5060d0,38605a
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
Alien Orchard|domes|d8587f,28b088,f8d8cc,b8d840,4f4278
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
Last Transmission|reactor|5f5870,a87f8a,d9cfd3,5fe0ff,1b1826`, W: `
Parrot King|forest|1f9f5f,f2c21f,d8352f,2a5fd0,4a1460|loud
Pink Inferno|volcano|e8306a,f0702a,f9d9c0,2fa8b0,2a1422|clash
Bone and Ink|ruins|e9e0cc,b9a98a,c86a4a,1a1a26,7f8f8a|flip
All Red|volcano|b02020,e06a5a,6a1818,2fc0b0,f0b8a8|mono
Carnival Ogre|banner|e0468f,2fa8c8,f5b82a,5a2fa0,8a1f2a|loud
Crimson Orchid|forest|c01f3f,d050b0,f0d0dc,8ab83a,2a0f20|clash
Porcelain Guard|banner|eef0f2,a8c0d8,3f6fb0,1c1430,d8b05a|flip
Bottle Green|forest|2f7a4a,78b088,16382a,e060a0,c5e0c8|mono
Tropical Raider|sea|f07a3a,18a0a0,f7d84a,c02f7a,1f3f8f|loud
Blood Orange|ruins|d8301f,f59a1f,f7e2c0,3f6fc0,301414|clash
Snow Assassin|peaks|dfe8ee,9fb0c4,b04a5a,14161f,6f8aa0|flip
Deep Blue|sea|2a5fa8,7aa8d8,16284a,f08a2a,c8dcf0|mono
Arcade Ghost|city|7a3fd0,2fd0b0,ff5f8f,f5e03a,1f2a80|loud
Toxic Lagoon|sea|9ac820,18a070,e8f0c0,d04a9a,10302a|clash
Ghost Bride|keep|e6e0ea,b8a5c8,8fb0a8,2a1030,d08a9a|flip
Purple Reign|keep|6a3fa0,a888d0,2a1648,d8e040,ddd0f0|mono
Poison Frog|mushrooms|2f6fe0,f5d52a,28b060,f0502a,501a70|loud
Lime and Gold|keep|a8c82a,f0b020,f5f0cf,6a3fa8,2a2a12|clash
Pale Machine|mech|e8e8e2,b0b8b0,e07a3a,121a20,6a9aa0|flip
Mustard|dunes|c8982a,e8cc7a,5a4010,5a50c0,f5ead0|mono
Sugar Skull|cavern|f06aa0,5fc8d8,ffb03a,7a2fb0,a01f3f|loud
Electric Tide|ship|2060d8,18b0c8,d5ecf0,ff7a3a,10163a|clash
Milk and Plum|domes|f0e4dc,d8a8a8,a07aa0,301028,8aa07a|flip
Rust on Rust|launch|a85028,d89068,4a2010,40a8d0,f0d0b8|mono
Stained Glass|keep|c8283a,2a58b8,f0b02a,2fa070,5a1a6a|loud
Violet Riot|mech|6a30c8,d040a0,ecd5ee,9ad83a,1a1030|clash
Sunbleached|dunes|efe0b8,d8a870,6fa8a8,2a1a14,b86a50|flip
Teal Depths|hall|1f8888,78c0c0,0e3438,f05a48,c8e6e4|mono
Neon Reef|sea|12a8b8,ff6a5a,a0d83a,8a3fc8,14407a|loud
Hot Coals|reactor|e04a1a,c01f50,f0c8a8,4fd0d0,241014|clash
Mint Executioner|hall|c8ead8,8fc0b0,e8a0a0,10241f,7a7ab0|flip
Rose Garden|ruins|c84a78,e898b0,5a1a34,60b050,f8d8e0|mono
Festival Mech|mech|f5a01f,d03a8a,2f9fd0,3fb050,5a1f80|loud
Flamingo Lancer|banner|f07890,f0803a,fbe6d8,2f6a8a,35182a|clash
Lemon Hex|mushrooms|f5eb9a,a8c068,d88ab0,1f1a38,7fa8b8|flip
Olive Parade|mech|7a8038,b0b870,343a14,c050c0,e0e4c0|mono
Candy Comet|planet|d85fc0,4fb8f0,f8d050,f0583a,3a1f8a|loud
Plum Rust|ruins|8a2a78,c04a30,e5c8b5,5fb090,201020|clash
Rose Quartz|cavern|f2ccd4,d8a0b8,a8c0d0,28142a,b07a5a|flip
New Penny|reactor|b87040,e0a880,502c14,30b890,f5dcc8|mono
Jester Court|banner|6a2fa0,f0c020,2fa060,f0508f,a01f1f|loud
Absinthe|mushrooms|5ab030,d8d020,f0f0c8,a0308a,1a2a14|clash
Cloud Pirates|ship|d5e8f4,f0e0c0,e08a70,101c38,8a98b8|flip
Night Violet|city|4a3a90,8a80c8,1c1440,f09030,d0ccf0|mono
Paper Lanterns|bridge|f05a3a,f7c84a,3f8fd8,2f9a6a,6a1f5a|loud
Berry Brawler|cavern|a01f6a,d8303a,f0c5c8,3fa0a0,240e1c|clash
Ivory Swarm|forest|ece6d0,c0c890,b88a60,1c2410,9a80a8|flip
Moss Only|mushrooms|5a7a30,98b868,26380e,d04858,d8e8b8|mono
Acid Opera|reactor|a8d020,c03fb0,3f5fd8,ff7a2a,501f6a|loud
Deep Signal|station|2f5fd8,b03fc8,d5d0f5,f0c83a,12103a|clash
Peach Wraith|bridge|fad4b8,c8b0d8,88b8b0,26183a,d87a6a|flip
Ice Only|peaks|4a9abc,90ccdf,1c4a62,e85a80,d8f0f4|mono
Kingfisher|bridge|1f7fd0,f58a2a,5fd0c0,c8305a,1a3a7a|loud
Mango Storm|dunes|f5a020,e85a3a,fae5b8,3f5fb0,3a1c14|clash
Ash Angel|volcano|dcdcde,b0a8a8,d8b050,240e10,8088a0|flip
Sandstone|bridge|c09868,e0c49a,5a3e20,3a78c8,f4e6d0|mono
Glow Market|city|f04f7f,f5c03a,35c0a0,4f4fe0,7a1f6a|loud
Jade Voltage|hall|18a060,30b8d8,d0f0e0,e0407a,0e2a2a|clash
Silver Tongue|station|d0d8e0,a0a8c0,90c0a0,0f1028,c07890|flip
Blackcurrant|cavern|702858,b06898,300e28,90c838,e4bcd8|mono`};
  const lab = h => Mix.toLab(Mix.toLinear(h)), NAMES = Object.entries(Data.COLORS).filter(([k, c]) => !c[2] && !/^glow|skin$/.test(k)).map(([, c]) => [c[0], lab(c[1])]);
  const nameOf = hex => { const t = lab(hex); return NAMES.map(([n, l]) => [n, Mix.difference(t, l)]).sort((a, b) => a[1] - b[1])[0][0]; };
  const CARDS = Object.entries(TEXT).flatMap(([deck, text]) => text.trim().split("\n").map((line, i) => { const [name, scene, hexes, wild] = line.split("|");
    return {id: deck + String(i + 1).padStart(2, "0"), deck, name, scene, wild, colors: hexes.split(",").map((h, n) => ({role: wild && n === 4 ? "Detail" : ROLES[n], hex: "#" + h, label: nameOf("#" + h)}))}; }));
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
  const drawn = new Map(), art = card => { const key = card.id + (card.moved || ""); return drawn.get(key) || drawn.set(key, picture(card)).get(key); };
  function picture(card) {
    const [a] = card.colors.slice(3, 4), rest = card.colors.filter(c => c !== a).map(c => c.hex).sort((x, y) => lab(x)[0] - lab(y)[0]);
    return `<svg class="paint-art" viewBox="0 0 300 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${SCENES[card.scene](random(card.id + card.name), [...rest, a.hex])}</svg>`;
  }
  // ---- finding cards by a color ----
  const TONES = {red: ["Red", "#c0262f"], pink: ["Pink", "#e8739a"], orange: ["Orange", "#e8782a"], yellow: ["Yellow", "#f2c12e"], tan: ["Gold and tan", "#c9a566"], brown: ["Brown", "#7a4f32"], green: ["Green", "#4f9a48"], teal: ["Teal", "#1f9a9a"], blue: ["Blue", "#2f66b8"], purple: ["Purple", "#7a45ac"], light: ["White and pale", "#eceae2"], grey: ["Grey and black", "#55585f"]};
  function tone(hex) {
    const [L, a, b] = lab(hex), c = Math.hypot(a, b), h = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
    if (c < 11) return L > 72 ? "light" : "grey"; if (L > 84 && c < 22) return "light"; if (L < 26 && c < 35) return "grey"; // too dark to lead as a color
    if (h >= 335 && L <= 45) return h < 355 ? "purple" : "red";
    if (h >= 335 || h < 38) return L > 62 || L > 45 && (h >= 335 || h < 12) ? "pink" : "red";
    if (h < 72) return L < 52 && c >= 55 ? h < 50 ? "red" : "orange" : L > 72 && c < 38 ? h < 52 ? "pink" : "tan" : L < 50 || c < 38 ? "brown" : "orange";
    if (h < 106) return h >= 76 && L >= 70 && c >= 60 || h >= 90 && L >= 70 && c >= 40 ? "yellow" : L < 48 ? h < 98 ? "brown" : "green" : h < 76 && c >= 65 ? "orange" : "tan";
    return h < 172 ? "green" : h < 240 ? "teal" : h < 298 ? "blue" : "purple";
  }
  for (const c of CARDS) { for (const x of c.colors) x.tone = tone(x.hex); c.tone = c.colors[0].tone; }
  // The card with the chosen color in charge: if it has another job, it trades places with the main color.
  function led(card, tint) {
    const at = card.colors.findIndex(x => x.tone === tint); if (at < 1) return card;
    return {...card, moved: card.colors[at].role.toLowerCase(), colors: card.colors.map((x, n) => ({...card.colors[n === 0 ? at : n === at ? 0 : n], role: x.role}))};
  }
  // ---- why a card works, or what makes it risky ----
  const WILD = {
    clash: ["Loud neighbors", "The two biggest colors are both strong and sit close on the wheel, so they fight. Keep them from touching: put the pale or the dark color between them."],
    flip: ["Dark accent", "The main color is pale and the accent is the darkest color, the reverse of the usual plan. Use the dark in small, sharp shapes and let the pale areas stay clean."],
    loud: ["Nothing quiet", "All five colors are strong, with no grey, cream or black to rest on. Give each one its own area and a very different size, or nothing will lead."],
    mono: ["One family", "Four of the colors are versions of one hue. Light and dark have to do the work, so push your shading and highlights harder than usual."]
  };
  const lch = hex => { const [L, a, b] = lab(hex); return [L, Math.hypot(a, b), (Math.atan2(b, a) * 180 / Math.PI + 360) % 360]; }, turn = (a, b, full = 360) => Math.min((a - b + full) % full, (b - a + full) % full), GREY = 14;
  // Steps round the twelve-color wheel from the main color (or the second, if the main is grey) to the accent.
  const LINKS = [["Neighbors", "in the same part of the wheel as", "Use light against dark to make it show."], ["Neighbors", "next door on the wheel to", "It looks calm and natural. Use light against dark to make it show."], ["Close relation", "two steps round the wheel from", "It is a gentle contrast, so give it bright highlights if you want it to lead the eye."],
    ["Square", "a quarter of the way round the wheel from", "That is a lively, slightly uneven contrast. It is the spacing of a square scheme."], ["Triangle", "a third of the way round the wheel from", "That is bold but balanced. It is the spacing of a triangle scheme."], ["Split opposite", "almost straight across the wheel from", "It stands out strongly without the full clash of an exact opposite."], ["Opposite", "straight across the wheel from", "That is the strongest contrast of hue, so a small amount draws the eye."]];
  const TERMS = {"Neighbors": "analogous", "Square": "tetradic", "Triangle": "triad", "Split opposite": "split-complementary", "Opposite": "complementary"};
  function why(card, hues) {
    const wheel = hues.map(h => lch(h.hex)[2]), near = h => wheel.map((w, i) => [turn(w, h), i]).sort((a, b) => a[0] - b[0])[0][1], [main, second, , accent] = card.colors, v = card.colors.map(c => lch(c.hex));
    const lead = v[0][1] >= GREY ? 0 : v[1][1] >= GREY ? 1 : -1, name = c => c.label.toLowerCase();
    if (v[3][1] < GREY) return {name: "Light against dark", text: `The ${name(accent)} accent has almost no hue of its own. It stands out by being ${v[3][0] < v[0][0] ? "darker" : "lighter"} than the ${name(main)} main color.`};
    if (lead < 0) return {name: "Neutral with a pop", text: `The two biggest colors are close to grey, so the ${name(accent)} accent is the only strong color you need. Even a tiny amount will lead the eye.`};
    const steps = turn(near(v[lead][2]), near(v[3][2]), 12), [title, place, tip] = LINKS[steps];
    return {name: title, term: TERMS[title], steps, text: `The ${name(accent)} accent is ${place} the ${name(lead ? second : main)} ${lead ? "second" : "main"} color. ${tip}`};
  }
  // ---- twists: a challenge to go with a card. order moves the colors to new jobs: main, second, third, accent, last ----
  const TWISTS = [["Swap the main and the accent.", [3, 1, 2, 0, 4]], ["Swap the main and the second color.", [1, 0, 2, 3, 4]], ["Turn it round: the last color leads and the main color is only a detail.", [4, 1, 2, 3, 0]], ["Let the third color lead and move the others down one.", [2, 0, 1, 3, 4]], ["Pass every color on to the next job.", [4, 0, 1, 2, 3]],
    ["Light the model from below, as if the accent color were glowing."], ["Light one side with the accent color and leave the other side cool and dark."], ["Use only four of the five colors. Choose the one to leave out before you start."], ["Put the accent color in exactly three places that form a triangle."], ["Put the accent color in one place only."],
    ["Use no black and no white. Shade with the darkest color and highlight with the lightest."], ["Shade every area with a little of the accent color mixed in."], ["Highlight every area toward the lightest color on the card, not toward white."], ["Put the strongest contrast of light and dark at the face, and keep everything else softer."], ["Paint the base in the main color's opposite, so the model stands out from it."],
    ["Use the dullest color on the largest area and the brightest on the smallest."], ["Fade one area from the main color into the second color."], ["Add freehand, a stripe or a simple pattern in the third color."], ["Paint all the metal without metallic paint, using only colors from this card."], ["Make the model look old: chips, dust and stains, all mixed from the card."],
    ["Glaze a thin layer of the accent color over the shadows."], ["Paint one weapon or relic in the two colors you would least expect to put together."], ["Finish it in one evening: one base coat, one shade and one highlight for each color."], ["Use this on a model you would never normally paint in these colors."]].map(([text, order], i) => ({id: "T" + i, text, order}));
  const twisted = (card, twist) => twist?.order ? {...card, colors: twist.order.map((from, n) => ({...card.colors[from], role: card.colors[n].role}))} : card;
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
  const WEAR = {knight: {armor: 0, cloak: 1, shield: 2, tabard: 3, leather: 4}, brute: {skin: 0, armor: 1, cloth: 2, metal: 3, leather: 4}, ork: {armor: 0, cloth: 1, base: 2, metal: 3, leather: 4}}, ORK = "#4f8a2f";
  const dress = (figure, card, start) => ({...start, ...(figure === "ork" ? {skin: ORK} : {}), ...Object.fromEntries(Object.entries(WEAR[figure]).map(([area, i]) => [area, card.colors[i].hex]))});
  // Each maker's main brush-on line. Airbrush, military and old lines are left out, and so are fluorescents, which do not paint like their swatch.
  const LINES = {"Vallejo": ["Vallejo Game Color", "Vallejo Model Color"], "Army Painter": ["Army Painter Warpaints Fanatic"], "AK": ["Standard", "Intense", "Pastel", "Color Punch", "Figures"].map(l => `AK ${l} (3rd Gen)`)};
  const MAKERS = {"Pro Acryl": "Pro Acryl", "Citadel": "Citadel", "Vallejo": "Vallejo Game and Model Color", "Army Painter": "Army Painter Fanatic", "AK": "AK 3rd Gen", "Two Thin Coats": "Two Thin Coats", "P3": "P3", "Scale75": "Scale75", "Reaper": "Reaper"};
  const ofMaker = (list, maker) => list.filter(p => p.kind === "paint" && (LINES[maker] || [maker]).includes(p.brand) && !/fluor|neon/i.test(p.name));
  const WHICH = {all: "All decks", ...DECKS, kept: "Cards I kept"};
  function mount(el, ctx) {
    const {esc, log} = ctx, next = pile(), nextTwist = pile();
    let twist = null, now = CARDS[0].id, which = "all", tint = "", only = false, maker = "Pro Acryl", mixing = -1, matches = [], turned = false, gridOf = null, upTo = PAGE;
    try { const k = JSON.parse(ctx.load(KEY)); if (byId.has(k?.now)) now = k.now; if (WHICH[k?.which]) which = k.which; if (MAKERS[k?.maker]) maker = k.maker; if (TONES[k?.tint]) tint = k.tint; only = k?.only === true; } catch { /* nothing kept */ }
    const keep = () => ctx.save(KEY, JSON.stringify({now, which, maker, tint, only}));
    const rows = id => log.list("card").filter(r => r.card === id), kept = () => new Set(log.list("card").map(r => r.card));
    const shown = () => { const k = which === "kept" ? kept() : null; const list = CARDS.filter(c => which === "all" || c.deck === which || k?.has(c.id)); if (!tint) return list;
      const first = list.filter(c => c.tone === tint); return only ? first : [...first, ...list.filter(c => c.tone !== tint && c.colors.some(x => x.tone === tint))]; };
    const view = id => twisted(led(byId.get(id), tint), twist);
    const strip = c => `<div class="paint-bands" aria-hidden="true">${c.colors.map((x, i) => `<i style="background:${x.hex};flex:${[5, 3, 2, 1, 2][i]}"></i>`).join("")}</div>`;
    function face(base) {
      const card = led(base, tint), c = twisted(card, twist), reason = why(c, ctx.HUES), owned = ctx.shelf.owned(), plans = c.colors.map(x => Armies.plan(x, owned)), near = plans.filter(p => p.have && /close|near/.test(p.match || "")).length, mine = rows(c.id).length > 0;
      return `<article class="card paint-card-now${turned ? " is-new" : ""}" aria-label="${esc(c.name)}"><div class="paint-card-front">${art(card)}${strip(c)}<div class="paint-mix-top"><h3 tabindex="-1" data-key="card">${esc(c.name)}</h3><span class="paint-tag">${c.id} · ${DECKS[c.deck]}</span></div>
        ${twist ? `<p class="paint-twist"><b>Your twist</b> ${esc(twist.text)}${twist.order ? " The colors here have moved to their new jobs." : ""}</p>` : ""}<div class="paint-bar"><button type="button" class="paint-btn" data-c-twist data-key="twist">${twist ? "Another twist" : "Add a twist"}</button>${twist ? '<button type="button" class="lnk" data-c-plain>Remove twist</button>' : ""}</div></div>
        <div>${card.moved ? `<p class="paint-why"><b>${TONES[tint][0]} in charge</b> ${TONES[tint][0]} is the ${card.moved} color on the original card. Here it trades places with the main color, so use it on the largest areas.</p>` : ""}${c.wild && !twist?.order && !card.moved ? `<p class="paint-why"><b>${WILD[c.wild][0]}</b> ${WILD[c.wild][1]}</p>` : ""}<p class="paint-why"><b>${reason.name}${reason.term ? ` (${reason.term})` : ""}</b> ${esc(reason.text)}</p><p class="src">${near === 5 ? "You can get near all five colors with what you own." : `You can get near ${near} of the 5 colors with what you own.`}</p>
        <ul class="paint-names">${c.colors.map((x, i) => `<li><i style="background:${x.hex}"></i><span><b>${x.role}: ${x.label.toLowerCase()} <code>${x.hex}</code></b><span class="src">${esc(plans[i].text)}${plans[i].match ? " · " + plans[i].match.toLowerCase() : ""}</span>${matches[i] ? `<span class="src">${esc(maker)} bottle: ${esc(matches[i].name)}${matches[i].number ? " " + esc(matches[i].number) : ""} · ${matches[i].match.toLowerCase()}</span>` : ""}</span><button type="button" class="lnk" data-c-mix="${i}" data-key="c-mix-${i}" aria-expanded="${mixing === i}" aria-label="How to mix the ${x.role.toLowerCase()} color">Mix</button></li>`).join("")}</ul>
        <div class="paint-bar"><button type="button" class="paint-btn" data-c-keep data-key="keep" aria-pressed="${mine}">${mine ? "Kept" : "Keep this card"}</button><button type="button" class="paint-btn" data-c-try="knight">Try on knight</button><button type="button" class="paint-btn" data-c-try="brute">Try on brute</button><button type="button" class="paint-btn" data-c-try="ork">Try on green-skinned brute</button></div>
        <div class="paint-bar"><label for="paint-maker">Bottle matches from<select id="paint-maker">${Object.entries(MAKERS).map(([m, t]) => `<option value="${m}"${m === maker ? " selected" : ""}>${t}</option>`).join("")}</select></label></div></div>
        ${mixing >= 0 ? `<div class="paint-mix"><div class="paint-mix-top"><h4>${esc(c.name)}: ${c.colors[mixing].role.toLowerCase()}</h4><button type="button" class="lnk" data-c-close>Close</button></div>${ctx.ways({hex: c.colors[mixing].hex, name: `${c.name}: ${c.colors[mixing].role}`})}</div>` : ""}</article>`;
    }
    function draw(key) {
      const list = shown(), page = list.slice(0, upTo), k = kept(), old = el.querySelector(".paint-hand-of"), sig = tint + page.map(c => c.id + k.has(c.id)).join();
      el.innerHTML = `<div class="paint-bar"><button type="button" class="paint-btn paint-draw" data-c-draw data-key="draw"${list.length ? "" : " disabled"}>Draw a card</button><label for="paint-which">From<select id="paint-which">${Object.entries(WHICH).map(([v, t]) => `<option value="${v}"${v === which ? " selected" : ""}>${t}</option>`).join("")}</select></label></div>
        <div class="paint-tints" role="group" aria-label="Show cards for a color"><button type="button" data-c-tint="" data-key="tint-" aria-pressed="${!tint}">Any color</button>${Object.entries(TONES).map(([v, [t, hex]]) => `<button type="button" data-c-tint="${v}" data-key="tint-${v}" aria-pressed="${v === tint}"><i style="background:${hex}"></i>${t}</button>`).join("")}</div>
        ${tint ? `<label class="paint-only" for="paint-only"><input type="checkbox" id="paint-only"${only ? " checked" : ""}> Only cards designed with this as the main color</label>` : ""}
        <p role="status" id="paint-card-msg"></p>${face(byId.get(now))}
        <h3 class="paint-browse">${WHICH[which]}${tint ? ", " + TONES[tint][0].toLowerCase() : ""} · ${list.length} ${list.length === 1 ? "card" : "cards"}</h3>${tint && !only && list.length ? `<p class="src">${list.filter(c => c.tone === tint).length} lead with this color. The rest have it in a smaller part, and it is moved to the main color for you.</p>` : ""}${list.length ? "" : which === "kept" && !k.size ? '<p>No cards kept yet. Draw one you like and choose <b>Keep this card</b>.</p>' : "<p>No cards here fit that color. Choose another color or deck.</p>"}
        <div class="paint-hand-of">${old && sig === gridOf ? "" : page.map(c => `<button type="button" data-c-show="${c.id}" data-key="show-${c.id}" aria-pressed="${c.id === now}" aria-label="${c.id}, ${esc(c.name)}${k.has(c.id) ? ", kept" : ""}">${art(led(c, tint))}${strip(led(c, tint))}<span><b>${esc(c.name)}</b><span class="src">${c.id}${k.has(c.id) ? " · kept" : ""}</span></span></button>`).join("")}</div>${list.length > upTo ? `<div class="paint-bar"><button type="button" class="paint-btn" data-c-more>Show ${Math.min(PAGE, list.length - upTo)} more</button></div>` : ""}
        <p class="note">Use the main color on the largest areas and save the accent for small, important ones, such as eyes, gems or one weapon. These palettes were chosen by eye and checked for light and dark contrast. Wild cards break the usual advice on purpose, so try those on a spare model first. None of the palettes has been tested on painted models. Bottle matches are by published color values.</p>`;
      // The same grid goes back in place, so drawing a card does not redraw every picture.
      if (old && sig === gridOf) { el.querySelector(".paint-hand-of").replaceWith(old); old.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.cShow === now)); } gridOf = sig;
      turned = false; if (key) [...el.querySelectorAll("[data-key]")].find(x => x.dataset.key === key)?.focus({preventScroll: true});
    }
    const held = () => el.contains(root.document.activeElement) ? root.document.activeElement.dataset.key || root.document.activeElement.id : "";
    // Bottle matches need the full list, which loads on first use of this tab.
    let turn = 0, here = false;
    async function match() {
      const my = ++turn, id = now, m = maker; matches = []; if (!here || !await ctx.loadList() || my !== turn) return;
      const list = ofMaker([...ctx.catalog.values()], m); matches = view(id).colors.map(c => Mix.nearest(c.hex, list, 1)[0]); redraw();
    }
    const redraw = () => { const h = held(); draw(h); if (/^paint-/.test(h)) el.querySelector("#" + h)?.focus({preventScroll: true}); };
    const go = (id, key) => { now = id; twist = null; mixing = -1; matches = []; turned = true; keep(); draw(key); match(); };
    el.addEventListener("change", e => { if (e.target.id === "paint-only") { only = e.target.checked; upTo = PAGE; keep(); redraw(); } else if (e.target.id === "paint-which") { which = e.target.value; upTo = PAGE; keep(); redraw(); } else if (e.target.id === "paint-maker") { maker = e.target.value; keep(); match(); } });
    el.addEventListener("click", e => {
      const d = e.target.closest("button")?.dataset; if (!d) return; const c = view(now);
      if (d.cDraw !== undefined) { const n = next(shown(), now); if (n) { go(n.id, "draw"); el.querySelector("#paint-card-msg").textContent = `Drew ${n.name}.`; } }
      else if (d.cTwist !== undefined || d.cPlain !== undefined) { twist = d.cPlain === undefined ? nextTwist(TWISTS, twist?.id) : null; mixing = -1; matches = []; draw("twist"); el.querySelector("#paint-card-msg").textContent = twist ? `Twist: ${twist.text}` : "Twist removed."; match(); }
      else if (d.cTint !== undefined) { // open on a card of that color, unless the one showing already has it
        tint = d.cTint; upTo = PAGE; mixing = -1; matches = []; const list = shown(); if (list.length && !list.some(x => x.id === now)) { now = list[0].id; twist = null; } keep(); draw("tint-" + tint);
        el.querySelector("#paint-card-msg").textContent = tint ? `${list.length} cards for ${TONES[tint][0].toLowerCase()}.` : "Showing every color."; match(); }
      else if (d.cMore !== undefined) { const first = shown()[upTo].id; upTo += PAGE; draw("show-" + first); }
      else if (d.cShow) { go(d.cShow, "card"); el.querySelector(".paint-card-now").scrollIntoView?.({block: "start"}); }
      else if (d.cKeep !== undefined) { const r = rows(now); if (r.length) r.forEach(x => log.remove(x.id)); else log.add("card", {card: now}); draw("keep"); }
      else if (d.cTry) ctx.tryOn?.(d.cTry === "ork" ? "brute" : d.cTry, start => dress(d.cTry, c, start), c.colors.map(x => [`${c.name}: ${x.role.toLowerCase()}`, x.hex]));
      else if (d.cMix) { mixing = mixing === +d.cMix ? -1 : +d.cMix; draw(d.key); if (mixing >= 0) el.querySelector(".paint-mix").scrollIntoView?.({block: "nearest"}); }
      else if (d.cClose !== undefined) { const k = "c-mix-" + mixing; mixing = -1; draw(k); }
    });
    // The tab is drawn when it is first opened, so the pictures do not slow the rest of the page.
    return {shown(tab) { const was = here; here = tab === "cards"; if (here) { if (!was) draw(); if (!matches.length) match(); } }, update: () => { if (here) redraw(); }, logged: () => { if (here) redraw(); }};
  }
  const api = {KEY, CARDS, DECKS, WILD, TWISTS, tone, led, why, twisted, lch, turn, SCENES, TONES, MAKERS, art, pile, dress, ofMaker, mount};
  if (node) module.exports = api; else root.WHPaintCards = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
