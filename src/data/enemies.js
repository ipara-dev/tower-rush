// Enemy archetypes. HP = wave base HP x hpMult (x difficulty).
// armor reduces physical damage, magicResist reduces magic damage (0-1).
// melee: damage dealt to soldiers per hit and seconds between hits (enemies without melee can't be blocked).
export const ENEMY_TYPES = {
  goblin: {name: 'Goblin', hpMult: 1, speed: 43, bounty: 7, leak: 1, radius: 9, armor: 0, magicResist: 0, melee: {damage: 4, rate: 1},
    body: '#71854c', head: '#a3b279', desc: 'Basic raider. Weak to everything.'},
  runner: {name: 'Wolf Runner', hpMult: .7, speed: 70, bounty: 7, leak: 1, radius: 9, armor: 0, magicResist: 0, melee: {damage: 3, rate: .8},
    body: '#b08254', head: '#a3b279', desc: 'Fast and fragile. Slow it with Frost or block it with soldiers.'},
  brute: {name: 'Orc Brute', hpMult: 2.6, speed: 30, bounty: 16, leak: 2, radius: 13, armor: .5, magicResist: 0, melee: {damage: 10, rate: 1.2},
    body: '#6a7776', head: '#a3b279', shield: true, desc: '50% armor. Arcane magic cuts through it.'},
  shaman: {name: 'Shaman', hpMult: 1.2, speed: 38, bounty: 14, leak: 1, radius: 10, armor: 0, magicResist: .5, melee: {damage: 3, rate: 1},
    heal: {every: 2.5, radius: 75, amount: .08}, body: '#5f7f8c', head: '#9db37a', desc: 'Heals nearby enemies. 50% magic resist; kill it with arrows or cannons.'},
  bat: {name: 'Cave Bat', hpMult: .55, speed: 62, bounty: 8, leak: 1, radius: 8, armor: 0, magicResist: 0, flying: true,
    body: '#4b3f55', head: '#7a6a86', desc: 'Flying. Ignores soldiers; Bombards cannot hit it.'},
  shield: {name: 'Shield Bearer', hpMult: 1.5, speed: 34, bounty: 15, leak: 1, radius: 11, armor: .1, magicResist: 0, shieldPool: .8, melee: {damage: 8, rate: 1.1},
    body: '#7b6b4f', head: '#a3b279', desc: 'Its shield absorbs physical hits (explosions break it twice as fast). Magic goes around it.'},
  brood: {name: 'Broodmother', hpMult: 2.2, speed: 32, bounty: 14, leak: 2, radius: 13, armor: .15, magicResist: .15, melee: {damage: 6, rate: 1},
    splits: {into: 'spider', count: 4}, body: '#4a3d33', head: '#6d5a47', desc: 'Bursts into 4 spiderlings when killed. Area damage helps.'},
  spider: {name: 'Spiderling', hpMult: .22, speed: 62, bounty: 2, leak: 1, radius: 6, armor: 0, magicResist: 0, melee: {damage: 2, rate: .7},
    body: '#5a4a3c', head: '#7a6650', desc: 'Small and quick.'},
  sapper: {name: 'Goblin Sapper', hpMult: 1.1, speed: 46, bounty: 12, leak: 1, radius: 10, armor: .2, magicResist: 0, melee: {damage: 14, rate: 1.4, splash: 32},
    body: '#8a5a3a', head: '#a3b279', desc: 'Throws bombs that hurt every soldier nearby.'},
  boss: {name: 'Troll Warlord', hpMult: 14, speed: 24, bounty: 150, leak: 5, radius: 19, armor: .3, magicResist: .2, melee: {damage: 40, rate: 1.5},
    enrage: {at: .5, speed: 1.5, summon: {kind: 'goblin', count: 5}}, shield: true, body: '#56465a', head: '#bc8c73',
    desc: 'Enrages at half health: moves faster and calls goblin reinforcements.'},
};
// The order enemies appear in the field guide.
export const ENEMY_ORDER = ['goblin', 'runner', 'brute', 'bat', 'shaman', 'shield', 'sapper', 'brood', 'spider', 'boss'];

export const DIFFICULTIES = {
  recruit: {name: 'Recruit', pips: 1, hp: .8, speed: .9, gold: 1.25, lives: 1.5, bounty: 1.1, desc: 'Relaxed. More gold and lives.'},
  soldier: {name: 'Soldier', pips: 2, hp: 1, speed: 1, gold: 1, lives: 1, bounty: 1, desc: 'The intended challenge.'},
  veteran: {name: 'Veteran', pips: 3, hp: 1.3, speed: 1.05, gold: .9, lives: .75, bounty: .9, desc: 'Tougher enemies, tighter gold.'},
  legend: {name: 'Legend', pips: 4, hp: 1.45, speed: 1.1, gold: .8, lives: .5, bounty: .85, desc: 'For masters. Spells start on cooldown.', spellsOnCooldown: true},
};
