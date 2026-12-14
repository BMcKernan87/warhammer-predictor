// heraldCleanList (tools/herald_collect.js) drops everything that can name a player from a Tabletop Herald
// list dialog and keeps every unit line. Synthetic texts only.
const assert = require('assert');
const {heraldCleanList} = require('../../tools/herald_collect.js');

const app40 = ["TESTER'S ARMEELISTE", '', 'Space Marines - Ultramarines - Assault Brethren', '', 'Force Disposition', '', 'Take and Hold', '',
  'Liste Akzeptiert', '', 'Max Mustermann Freitag (1995 points)', '', 'Space Marines', 'Ultramarines',
  'Assault Brethren (3 Detachment Points)', 'Strike Force (2000 points)', '', 'CHARACTERS', '', 'Captain (90 points)', '• Warlord'].join('\n');
let c = heraldCleanList(app40);
assert(!/TESTER|Mustermann/.test(c), 'name lines dropped');
assert(/^Space Marines - Ultramarines - Assault Brethren/.test(c), 'header kept');
assert(/List \(1995 Points\)/.test(c), 'title becomes List (N Points)');
assert(/Captain \(90 points\)/.test(c) && /Strike Force \(2000 points\)/.test(c), 'unit and size lines kept');
assert(/^Space Marines$/m.test(c), 'faction line kept');

const aos = ["TESTER'S ARMEELISTE", '', 'Grand Alliance Order - Sylvaneth', '', 'Battle Tactics', '', 'Flanking Firestorm', '', 'Liste Akzeptiert', '',
  'Frisch bemalt von Erika, bitte nicht anfassen', '', 'Erikas Wald 2000/2000 pts', '', 'Sylvaneth', 'Glade Defenders',
  "General's Handbook 2026-27", '', "General's Regiment", 'Warsong Revenant (190)', '• General', 'Branchwych (100)'].join('\n');
c = heraldCleanList(aos);
assert(!/Erika|TESTER/.test(c), 'free text and title dropped: ' + c);
assert(/List \(2000 Points\)/.test(c), 'AoS title becomes List (N Points)');
assert(/Warsong Revenant \(190\)/.test(c) && /Branchwych \(100\)/.test(c) && /^Sylvaneth$/m.test(c), 'AoS units and faction kept');

const nr = ["TESTER'S ARMEELISTE", 'Armies of Chaos - Death Guard - Virulent Vectorium', 'In Überprüfung', '++++++++++', 'List Name: Erikas Seuche', '++++++++++',
  'Char1: 1x Typhus (90 pts)'].join('\n');
c = heraldCleanList(nr);
assert(!/Erika/.test(c) && /List Name: List/.test(c) && /Typhus \(90 pts\)/.test(c), 'newrecruit list name dropped, units kept');
const nr2 = ["TESTER'S ARMEELISTE", 'Armies of the Imperium - Imperial Knights - Valourstrike Lance', 'Liste Akzeptiert', '',
  'Char1: 2x Canis Rex (415 pts): Warlord', 'Char2: 1x Knight Crusader (395 pts)'].join('\n');
c = heraldCleanList(nr2);
assert(/Char1: 2x Canis Rex \(415 pts\)/.test(c) && /Knight Crusader \(395 pts\)/.test(c), 'unit lines with points are never taken for a title: ' + c);

const titled = ["TESTER'S ARMEELISTE", 'Armies of Chaos - Death Guard - Virulent Vectorium', 'Liste Akzeptiert', '',
  'Chaos - Death Guard - Erikas Seuche - [1995 pts]', '', 'Death Guard', 'Strike Force (2000 points)', 'Typhus (90 points)'].join('\n');
c = heraldCleanList(titled);
assert(!/Erika/.test(c) && /List \(1995 Points\)/.test(c) && /Typhus \(90 points\)/.test(c), 'export title replaced: ' + c);
const bullets = ["TESTER'S ARMEELISTE", 'Space Marines - Dark Angels - Assault Brethren', 'In Überprüfung', '',
  'Erikas Recon | Space Marines | 2000 pts', '', '• Captain (CH, PW) [80]', '• Land Speeder (AI, MM) [105]', '• 5 Scout Squad [65]'].join('\n');
c = heraldCleanList(bullets);
assert(!/Erika/.test(c) && /Captain \(CH, PW\) \[80\]/.test(c) && /Land Speeder/.test(c) && /Scout Squad/.test(c), 'bullet unit lines kept: ' + c);
console.log('herald_clean: ok');
