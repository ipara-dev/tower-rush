// Level 1. Everything the simulation and the terrain painter need lives here.
// Waves are authored as groups: {enemy, count, every (seconds between spawns), at (start time in the wave)}.
const g = (enemy, count, every = 1, at = 0) => ({enemy, count, every, at});

export default {
  id: 'whispering-pass',
  number: 1,
  region: 'The Greenwood',
  name: 'Whispering Pass',
  size: {w: 1100, h: 720},
  startGold: 260,
  lives: 20,
  autoWaveDelay: 20,       // countdown between waves when Auto waves is on; calling early pays gold
  earlyCallGold: 2,        // gold per second skipped
  path: [[-40, 300], [135, 300], [214, 353], [221, 474], [318, 509], [428, 479], [473, 379], [462, 253], [540, 207], [649, 230],
    [700, 328], [712, 446], [799, 488], [910, 456], [947, 357], [1140, 357]],
  sites: [[143, 402], [298, 285], [329, 413], [426, 575], [382, 239], [558, 320], [580, 132], [651, 524], [798, 359], [860, 574],
    [987, 480], [972, 254]],
  waves: [
    {name: 'The scouting party', baseHp: 62, bonus: 30, groups: [g('goblin', 8, 1.1)]},
    {name: 'Into the undergrowth', baseHp: 73, bonus: 35, groups: [g('goblin', 8, 1), g('runner', 5, .9, 4)]},
    {name: 'Iron and fury', baseHp: 84, bonus: 40, groups: [g('goblin', 8, .9), g('brute', 3, 3, 3)]},
    {name: 'Wings over the pass', baseHp: 94, bonus: 45, groups: [g('goblin', 6, 1), g('bat', 8, .7, 5)]},
    {name: 'The witch-doctors', baseHp: 108, bonus: 50, groups: [g('brute', 3, 2.5), g('shaman', 3, 3, 1), g('goblin', 8, .8, 2)]},
    {name: 'A gathering storm', baseHp: 122, bonus: 55, groups: [g('runner', 10, .6), g('bat', 6, .8, 4), g('brute', 3, 2.5, 6)]},
    {name: 'The shield wall', baseHp: 135, bonus: 60, groups: [g('shield', 5, 2), g('shaman', 2, 4, 2), g('goblin', 10, .7, 1)]},
    {name: 'Sappers in the brush', baseHp: 151, bonus: 65, groups: [g('sapper', 6, 1.6), g('brute', 4, 2.5, 3), g('bat', 8, .6, 8)]},
    {name: 'The brood awakens', baseHp: 169, bonus: 70, groups: [g('brood', 5, 2.4), g('goblin', 10, .7, 1), g('shaman', 2, 5, 4)]},
    {name: 'No way back', baseHp: 189, bonus: 80, groups: [g('shield', 4, 2), g('brute', 5, 2, 2), g('bat', 10, .5, 6), g('sapper', 4, 1.5, 10)]},
    {name: 'The final warning', baseHp: 209, bonus: 90, groups: [g('runner', 14, .45), g('brood', 4, 2.5, 3), g('shaman', 3, 3, 5), g('shield', 4, 2, 9)]},
    {name: 'The siege of Greenwood', baseHp: 223, bonus: 0, groups: [g('goblin', 12, .6), g('brute', 4, 2, 3), g('bat', 8, .6, 6), g('boss', 1, 1, 12), g('shaman', 3, 2, 14)]},
  ],
  // Counter-aware build order used by the balance bot (tools/balance.js): [action, site, arg].
  botPlan: [['build', 2, 0], ['build', 5, 1], ['build', 3, 4], ['up', 2, 1], ['up', 5, 1], ['build', 8, 0], ['up', 2, 2], ['spec', 2, 1], ['up', 5, 2],
    ['spec', 5, 0], ['build', 0, 2], ['up', 3, 1], ['up', 8, 1], ['up', 0, 1], ['up', 3, 2], ['spec', 3, 0], ['up', 8, 2], ['spec', 8, 1], ['up', 0, 2],
    ['spec', 0, 1], ['build', 10, 1], ['up', 10, 1], ['up', 10, 2], ['spec', 10, 0], ['build', 7, 3], ['up', 7, 1], ['up', 7, 2], ['spec', 7, 0],
    ['build', 11, 2], ['up', 11, 1], ['up', 11, 2], ['spec', 11, 1], ['build', 4, 0], ['up', 4, 1], ['up', 4, 2], ['spec', 4, 1]],
  terrain: {
    seed: 7231,
    water: [[760, -30], [748, 72], [788, 128], [864, 158], [928, 177], [997, 221], [1110, 229]],
    ripples: {count: 45, x: 780, w: 300, y: 125, slope: .3, jitter: 20},
    bridge: {x: 922, y: 176, angle: .38},
    noTrees: [[750, -Infinity, Infinity, 250], [990, 250, Infinity, 420]], // [xMin, yMin, xMax, yMax], exclusive
    castle: {x: 1052, y: 381},
    sign: {x: 44, y: 243},
    mushrooms: [[179, 549], [609, 438], [336, 199], [854, 277]],
  },
  text: {
    tip: 'Block the road with Barracks where your towers overlap. Armor shrugs off arrows; magic does not.',
    victory: ['VICTORY · THE GREENWOOD ENDURES', 'You held the line, Commander.'],
  },
};
