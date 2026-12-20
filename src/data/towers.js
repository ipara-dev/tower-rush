// Tower definitions. `type` ids are array indexes and stay stable.
// damageType: physical (reduced by armor), magic (reduced by magic resist), true (ignores both).
export const TOWER_TYPES = [
  {id: 'archer', name: 'Archer Tower', sub: 'Fast, hits flyers', icon: '♜', cost: 70, range: 140, damage: 11, rate: .7, color: '#ccdf87',
    damageType: 'physical', air: true, projectile: {speed: 430}},
  {id: 'arcane', name: 'Arcane Spire', sub: 'Magic, ignores armor', icon: '✦', cost: 100, range: 135, damage: 28, rate: 1.3, color: '#bd9ee7',
    damageType: 'magic', air: true, projectile: {speed: 430}},
  {id: 'bombard', name: 'Bombard Tower', sub: 'Area damage, ground only', icon: '◉', cost: 125, range: 150, damage: 30, rate: 1.9, color: '#e8ae6e',
    damageType: 'physical', air: false, projectile: {speed: 270, splash: 55, falloff: .5}},
  {id: 'frost', name: 'Frost Obelisk', sub: 'Slows ground and air', icon: '❄', cost: 90, range: 125, damage: 7, rate: .9, color: '#9adbe6',
    damageType: 'magic', air: true, projectile: {speed: 430, slow: [.3, .4, .5], slowTime: 2}},
  {id: 'barracks', name: 'Barracks', sub: 'Soldiers block the road', icon: '⚔', cost: 90, range: 120, damage: 0, rate: 0, color: '#e6c27a',
    damageType: 'physical', air: false, soldiers: {count: 3, hp: [60, 95, 140], damage: [4, 7, 11], rate: 1, armor: [0, .1, .2], respawn: 9}},
];

export const TOWER_RULES = {
  maxLevel: 3,            // levels 1-3 by upgrading; level 4 = a specialization
  rangePerLevel: 15,
  damagePerLevel: .6,     // +60% base damage per level above 1
  ratePerLevel: .12,      // attack interval divided by (1 + 12% per level above 1)
  upgradeCostFactor: .8,  // upgrade cost = base cost * 0.8 * current level
  refund: .6,
  firstShotDelay: .2,
};

// Two specializations per tower, unlocked at level 3. Multipliers apply on top of level-3 stats.
export const TOWER_SPECS = [
  [
    {id: 'longbow', name: 'Longbow Watch', cost: 170, desc: 'Huge range. 20% chance of a triple-damage critical shot.', range: 70, damageMult: 1.7, rateMult: 1.25, crit: {chance: .2, mult: 3}},
    {id: 'volley', name: 'Volley Loft', cost: 170, desc: 'Fires at up to 3 enemies at once.', range: -5, damageMult: 1.15, rateMult: .85, multishot: 3},
  ],
  [
    {id: 'storm', name: 'Stormcaller', cost: 210, desc: 'Lightning jumps to 3 more enemies (70% each jump).', damageMult: 1.25, chain: {jumps: 3, range: 75, falloff: .7}},
    {id: 'hex', name: 'Hexwright', cost: 210, desc: 'Curses targets: they take 30% more damage from everything for 4s.', damageMult: 1.2, hex: {mult: 1.3, time: 4}},
  ],
  [
    {id: 'mortar', name: 'Siege Mortar', cost: 230, desc: 'Very long range and a bigger blast. Cannot hit enemies closer than 80.', range: 100, damageMult: 1.8, rateMult: 1.35, splash: 80, minRange: 80, projectileSpeed: 220},
    {id: 'fire', name: 'Firebrand', cost: 230, desc: 'Shells leave burning ground (30 magic damage per second for 3s).', damageMult: 1.1, fire: {radius: 50, dps: 30, time: 3}},
  ],
  [
    {id: 'glacier', name: 'Glacier Heart', cost: 190, desc: 'Every 7s a frost pulse freezes everything in range for 1.4s.', damageMult: 1.2, slow: .6, pulse: {every: 7, freeze: 1.4, damage: 25}},
    {id: 'rime', name: 'Rime Lance', cost: 190, desc: 'Heavy ice shards. +50% damage to slowed enemies and shreds 25% armor.', damageMult: 4.5, rateMult: 1.3, shatter: 1.5, shred: {amount: .25, time: 4}},
  ],
  [
    {id: 'shieldwall', name: 'Shieldwall', cost: 190, desc: 'Heavily armored soldiers with twice the health.', soldierHp: 2.2, soldierArmor: .3, soldierDamage: 1.15},
    {id: 'rangers', name: 'Rangers', cost: 190, desc: 'Two rangers who shoot arrows (also at flyers) when not in melee.', soldierCount: 2, soldierHp: 1.2, soldierDamage: 1.3, ranged: {range: 115, damage: 14, rate: 1}},
  ],
];

export const TARGET_MODES = ['first', 'strong', 'last', 'close'];
export const TARGET_LABELS = {first: 'First enemy', strong: 'Strongest enemy', last: 'Last enemy', close: 'Nearest enemy'};

// Commander spells: no hero to control, just well-timed help.
export const SPELLS = {
  meteor: {name: 'Meteor Volley', key: 'q', icon: '☄', cooldown: 45, firstCooldown: 20, radius: 70, meteors: 3, damage: 110, splash: 55, desc: 'Three meteors strike the target area (true damage).'},
  militia: {name: 'Call to Arms', key: 'w', icon: '⚑', cooldown: 25, firstCooldown: 8, radius: 35, count: 2, hp: 80, damage: 7, life: 20, desc: 'Two militia join the fight on the road for 20s.'},
};
