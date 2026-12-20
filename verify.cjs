// Headless regression checks: `node verify.cjs` (or `npm test`).
// Part 1 tests the pure simulation. Part 2 drives the full UI against a fake DOM and canvas.
const assert = require('node:assert/strict');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; }
  catch (err) { console.error('FAIL: ' + name); throw err; }
}

(async () => {
  const {createGame, TICK} = await import('./src/sim/game.js');
  const {createRng} = await import('./src/sim/rng.js');
  const {LEVELS} = await import('./src/data/levels/index.js');
  const {createEffects, MAX_PARTICLES} = await import('./src/render/effects.js');
  const {createApp} = await import('./src/ui/app.js');
  const {runStrategy, runLevel, assess, STRATEGIES} = await import('./tools/balance.js');
  const {compileWave} = await import('./src/sim/game.js');
  const soundModule = await import('./src/audio/sound.js');
  const level = LEVELS[0];

  // ---------------------------------------------------------------- Part 1: simulation
  test('level data is valid', () => {
    for (const l of LEVELS) {
      assert.ok(l.waves.length > 0 && l.sites.length > 0 && l.path.length > 1, l.id);
      const g = createGame(l);
      for (const w of l.waves) {
        assert.ok(w.groups.length > 0 && w.baseHp > 0, l.id + ' wave');
        for (const grp of w.groups) assert.ok(g.enemyTypes[grp.enemy] && grp.count > 0, `${l.id}: unknown enemy ${grp.enemy}`);
      }
      for (const [x, y] of l.sites) assert.ok(g.path.distanceTo(x, y) > 40, `${l.id}: site ${x},${y} sits on the road`);
    }
  });

  test('build, upgrade, sell economy', () => {
    const g = createGame(level);
    assert.equal(g.build(0, 0).ok, true);
    assert.equal(g.gold, 190);
    assert.equal(g.build(0, 1).ok, false, 'occupied site');
    const t = g.towers[0];
    assert.equal(g.upgrade(t), true);
    assert.equal(t.level, 2); assert.equal(g.gold, 134);
    assert.equal(g.towerRange(t), 155);
    assert.equal(g.sell(t), 75);
    assert.equal(g.towers.length, 0); assert.equal(g.gold, 209);
    g.gold = 10;
    assert.deepEqual(g.build(1, 2), {ok: false, reason: 'gold', missing: 115});
  });

  test('upgrade guards: gold and max level', () => {
    const g = createGame(level);
    const t = g.build(0, 0).tower;
    g.gold = 0; assert.equal(g.upgrade(t), false); assert.equal(t.level, 1);
    g.gold = 1e6; g.upgrade(t); g.upgrade(t);
    assert.equal(t.level, 3); assert.equal(g.upgrade(t), false, 'max level');
  });

  test('targeting cycles first -> strong -> last -> close', () => {
    const g = createGame(level), t = g.build(0, 0).tower, seen = [t.target];
    for (let i = 0; i < 4; i++) { g.cycleTarget(t); seen.push(t.target); }
    assert.deepEqual(seen, ['first', 'strong', 'last', 'close', 'first']);
  });

  test('undefended waves leak lives, then the game ends', () => {
    const g = createGame(level);
    g.startWave(); g.runWave();
    assert.equal(g.wave, 1); assert.equal(g.lives, 12);
    g.startWave(); for (let i = 0; i < 40000 && !g.ended; i++) g.step(.05);
    assert.equal(g.lives, 0); assert.equal(g.ended, true); assert.equal(g.won, false);
  });

  test('fully upgraded defense wins all waves', () => {
    const g = createGame(level);
    g.gold = 1e6;
    for (let i = 0; i < g.sites.length; i++) { const t = g.build(i, i % 5).tower; g.upgrade(t); g.upgrade(t); g.specialize(t, i % 2); }
    for (let w = 0; w < g.waveCount && !g.ended; w++) { g.startWave(); g.runWave(); }
    assert.equal(g.wave, g.waveCount); assert.equal(g.ended, true); assert.equal(g.won, true); assert.ok(g.lives > 0);
    assert.equal(g.startWave(), false, 'no waves after the end');
  });

  test('auto waves launch after the countdown; manual mode never does', () => {
    const g = createGame(level);
    const delay = level.autoWaveDelay;
    g.wave = 1; g.setAutoWave(true); g.step(delay - 1);
    assert.equal(g.wave, 1);
    g.step(1.1); assert.equal(g.wave, 2);
    const m = createGame(level);
    m.wave = 1; m.intermission = 8; m.step(30);
    assert.equal(m.wave, 1);
  });

  test('events fire for the UI and effects', () => {
    const g = createGame(level), seen = new Set();
    g.on('*', type => seen.add(type));
    g.build(0, 0); g.startWave(); g.runWave();
    for (const type of ['built', 'change', 'waveStarted', 'spawned', 'newEnemy', 'shot', 'impact', 'killed', 'leak', 'waveCleared']) assert.ok(seen.has(type), type);
  });

  test('fixed timestep: frame rate does not change the outcome', () => {
    const play = frameDt => {
      const g = createGame(level);
      g.build(0, 0); g.build(2, 1); g.build(5, 2); g.startWave();
      let ticks = 0;
      while (ticks < 1800) ticks += g.advance(frameDt); // 30 seconds of game time
      return JSON.stringify([g.gold, g.lives, g.kills, g.towers.map(t => t.cool)]);
    };
    const at60 = play(TICK), at144 = play(1 / 144), at30 = play(1 / 30);
    assert.equal(at144, at60);
    assert.equal(at30, at60);
  });

  test('seeded RNG is reproducible', () => {
    const a = createRng(42), b = createRng(42), c = createRng(43);
    const seqA = Array.from({length: 5}, a.next), seqB = Array.from({length: 5}, b.next);
    assert.deepEqual(seqA, seqB);
    assert.notDeepEqual(seqA, Array.from({length: 5}, c.next));
    assert.ok(seqA.every(v => v >= 0 && v < 1));
  });

  test('balance bot is deterministic', () => {
    const a = runStrategy(level, STRATEGIES.planned), b = runStrategy(level, STRATEGIES.planned);
    assert.deepEqual(a, b);
    assert.equal(runStrategy(level, STRATEGIES.nothing).won, false);
  });

  test('balance targets hold on every difficulty (one-tower and greedy bots lose, the planned build wins)', () => {
    for (const difficulty of ['recruit', 'soldier', 'veteran', 'legend']) assert.deepEqual(assess(runLevel(level, {difficulty}), difficulty), [], difficulty);
  });

  // A small sandbox: one enemy of a given kind placed on the road, no waves running.
  function sandbox(kind, opts = {}) {
    const g = createGame(level, opts);
    g.wave = 1; g.active = false;
    const e = {id: 999, kind, d: 300, hp: 100, max: 100, speed: 0, slowAmt: 0, slowTime: 0, frozen: 0, hexTime: 0, hexMult: 1, shredTime: 0, shred: 0,
      shield: 0, shieldMax: 0, flying: !!g.enemyTypes[kind].flying, blocker: null, attackCool: 0, healCool: 99, enraged: false, phase: 0, ...g.path.pointAt(300)};
    g.enemies.push(e);
    return {g, e};
  }

  test('armor stops arrows, magic resist stops spells, true damage ignores both', () => {
    let {g, e} = sandbox('brute');
    g.hurt(e, 40, 'physical'); assert.equal(e.hp, 80, '50% armor');
    g.hurt(e, 40, 'magic'); assert.equal(e.hp, 40, 'magic ignores armor');
    ({g, e} = sandbox('shaman'));
    g.hurt(e, 40, 'magic'); assert.equal(e.hp, 80, '50% magic resist');
    g.hurt(e, 40, 'true'); assert.equal(e.hp, 40);
  });

  test('shields absorb physical damage, explosions break them twice as fast, magic goes around', () => {
    const {g, e} = sandbox('shield');
    e.shield = 50;
    g.hurt(e, 30, 'physical'); assert.equal(e.shield, 20); assert.equal(e.hp, 100);
    g.hurt(e, 30, 'physical', {splash: true}); assert.equal(e.shield, 0); assert.ok(Math.abs(e.hp - 82) < 1e-9, 'rest goes through armor');
    e.shield = 50; g.hurt(e, 10, 'magic'); assert.equal(e.shield, 50); assert.equal(e.hp, 72);
  });

  test('curses and armor shred raise damage taken', () => {
    const {g, e} = sandbox('brute');
    e.hexTime = 2; e.hexMult = 1.3; g.hurt(e, 20, 'magic'); assert.equal(e.hp, 74);
    e.hexTime = 0; e.shredTime = 2; e.shred = .25; g.hurt(e, 40, 'physical'); assert.equal(e.hp, 44, 'armor 50% - 25% shred');
  });

  test('flying enemies: Bombards and soldiers ignore them, Archers shoot them', () => {
    const {g, e} = sandbox('bat');
    const [x, y] = [e.x + 40, e.y + 40];
    const site = g.sites.findIndex(([sx, sy]) => Math.hypot(sx - e.x, sy - e.y) < 120);
    const bomb = g.build(site, 2).tower;
    for (let i = 0; i < 30; i++) g.step(.05);
    assert.equal(g.shots.length, 0, 'no bombard shots at a bat'); assert.equal(e.hp, 100);
    g.sell(bomb); g.gold = 1000;
    g.build(site, 0);
    for (let i = 0; i < 30; i++) g.step(.05);
    assert.ok(e.hp < 100, 'archers hit bats');
    void x; void y;
  });

  test('barracks soldiers block ground enemies, die, and respawn', () => {
    const g = createGame(level); g.gold = 1e4;
    const t = g.build(0, 4).tower;
    assert.equal(g.soldiers.length, 3);
    assert.ok(g.path.distanceTo(t.rally.x, t.rally.y) < 2, 'rally point on the road');
    g.startWave();
    let blocked = false;
    for (let i = 0; i < 2000 && g.active; i++) { g.step(.02); if (g.enemies.some(e => e.blocked)) blocked = true; }
    assert.ok(blocked, 'an enemy was blocked');
    const s = g.soldiers[0]; s.hp = 1;
    const {g: g2, e} = sandbox('brute'); void g2; void e;
    // Kill a soldier directly through enemy melee
    const brute = {...g.enemies[0] ?? {}, id: 5000, kind: 'brute', d: 0, hp: 500, max: 500, speed: 0, slowAmt: 0, slowTime: 0, frozen: 0, hexTime: 0, hexMult: 1,
      shredTime: 0, shred: 0, shield: 0, flying: false, blocker: s, attackCool: 0, healCool: 99, x: s.x, y: s.y, blocked: true};
    s.target = brute; g.enemies.push(brute); g.active = true; g.queue = []; g.spawnLeft = 0;
    g.step(.02);
    assert.equal(s.dead, true, 'soldier died');
    g.enemies = []; g.active = false;
    for (let i = 0; i < 600; i++) g.step(.02);
    assert.equal(s.dead, false, 'soldier respawned');
  });

  test('rally points must be on the road within range', () => {
    const g = createGame(level);
    const t = g.build(2, 4).tower, [sx, sy] = g.sites[2];
    assert.equal(g.setRally(t, sx, sy), false, 'not on the road');
    const p = g.path.pointAt(560);
    assert.equal(g.setRally(t, p.x, p.y), Math.hypot(p.x - sx, p.y - sy) <= g.towerRange(t));
  });

  test('specializations unlock at level 3 and change how towers fight', () => {
    const g = createGame(level); g.gold = 1e5;
    const t = g.build(2, 0).tower;
    assert.equal(g.specialize(t, 1), false, 'needs level 3');
    g.upgrade(t); g.upgrade(t);
    assert.equal(g.upgradeCost(t), Infinity);
    assert.equal(g.specialize(t, 1), true);
    assert.equal(t.level, 4); assert.equal(g.specOf(t).id, 'volley');
    g.startWave();
    let multi = false;
    g.on('shot', ({tower}) => { if (tower === t && g.shots.filter(s => s.towerId === t.id).length >= 2) multi = true; });
    for (let i = 0; i < 1500 && g.active; i++) g.step(.02);
    assert.ok(multi, 'volley fires several arrows');
  });

  test('stormcaller chains, firebrand burns, glacier freezes', () => {
    // Each specialization gets its own battle so nothing else kills the enemies first.
    function battle(site, type, spec, watch) {
      const g = createGame(level); g.gold = 1e5;
      const t = g.build(site, type).tower; g.upgrade(t); g.upgrade(t); g.specialize(t, spec);
      const seen = new Set(); g.on('*', type => seen.add(type));
      let flag = false;
      for (let w = 0; w < 3; w++) { g.startWave(); g.runWave(.02, 40000, () => { if (watch(g)) flag = true; }); }
      return {seen, flag};
    }
    assert.ok(battle(2, 1, 0, () => false).seen.has('chain'), 'chain lightning');
    assert.ok(battle(2, 2, 1, g => g.zones.length > 0).flag, 'burning ground');
    const glacier = battle(2, 3, 0, g => g.enemies.some(e => e.frozen > 0));
    assert.ok(glacier.flag && glacier.seen.has('pulse'), 'freeze pulse');
  });

  test('spells: meteor damages an area, militia fight then leave, both respect cooldowns', () => {
    const {g, e} = sandbox('goblin');
    g.spellCooldowns.meteor = 0; g.spellCooldowns.militia = 0;
    assert.equal(g.castSpell('meteor', e.x, e.y).ok, true);
    assert.equal(g.castSpell('meteor', e.x, e.y).reason, 'cooldown');
    e.hp = 1000; e.max = 1000;
    for (let i = 0; i < 60; i++) g.step(.05);
    assert.ok(e.hp < 1000 - 150, 'meteors hit');
    assert.equal(g.castSpell('militia', 5, 5).reason, 'target', 'militia need the road');
    const p = g.path.pointAt(900);
    assert.equal(g.castSpell('militia', p.x, p.y).ok, true);
    assert.equal(g.soldiers.filter(s => s.kind === 'militia').length, 2);
    for (let i = 0; i < 25 * 20; i++) g.step(.05);
    assert.equal(g.soldiers.filter(s => s.kind === 'militia').length, 0, 'militia leave');
  });

  test('broodmothers split, shamans heal, the warlord enrages and calls goblins', () => {
    let {g, e} = sandbox('brood');
    g.hurt(e, 1000, 'true'); g.step(.01);
    assert.equal(g.enemies.filter(x => x.kind === 'spider').length, 4);
    ({g, e} = sandbox('shaman'));
    e.healCool = 0; e.hp = 50; g.step(.01);
    assert.ok(e.hp > 50, 'healed');
    ({g, e} = sandbox('boss'));
    g.hurt(e, 55, 'true');
    assert.equal(e.enraged, true);
    assert.equal(g.enemies.filter(x => x.kind === 'goblin').length, 5);
  });

  test('difficulty modes scale enemies, gold, lives and spells', () => {
    const soldier = createGame(level), legend = createGame(level, {difficulty: 'legend'}), recruit = createGame(level, {difficulty: 'recruit'});
    assert.ok(legend.lives < soldier.lives && recruit.lives > soldier.lives);
    assert.ok(legend.gold < soldier.gold && recruit.gold > soldier.gold);
    assert.equal(legend.spellCooldowns.meteor, legend.spells.meteor.cooldown);
    for (const g of [soldier, legend]) { g.startWave(); g.step(1); }
    assert.ok(legend.enemies[0].max > soldier.enemies[0].max);
  });

  test('calling a wave early pays gold; waves are authored groups', () => {
    const g = createGame(level);
    g.startWave(); g.runWave();
    g.setAutoWave(true); g.step(5);
    const gold = g.gold, bonus = g.earlyBonus();
    assert.ok(bonus > 0);
    g.startWave(); assert.equal(g.gold, gold + bonus);
    const q = compileWave({groups: [{enemy: 'goblin', count: 2, every: 1}, {enemy: 'bat', count: 1, at: .5}]});
    assert.deepEqual(q.map(x => x.kind), ['goblin', 'bat', 'goblin']);
  });

  test('particles: trail types, cap and expiry', () => {
    const fx = createEffects(createGame(level).towerTypes);
    fx.trail({x: 0, y: 0, type: 0}, .2); assert.ok(fx.particles.some(p => p.kind === 'spark'));
    fx.trail({x: 0, y: 0, type: 2}, .2); assert.ok(fx.particles.some(p => p.kind === 'ember') && fx.particles.some(p => p.kind === 'smoke'));
    fx.trail({x: 0, y: 0, type: 3}, .2); assert.ok(fx.particles.some(p => p.kind === 'frost'));
    for (let i = 0; i < 100; i++) fx.burst(0, 0, '#ffffff', 20);
    assert.ok(fx.particles.length <= MAX_PARTICLES);
    fx.update(2); assert.equal(fx.particles.length, 0, 'particles expire');
  });
  test('sound engine is safe without Web Audio and maps game events', () => {
    const {createSound, attachSound} = soundModule;
    const store = new Map(), storage = {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v)};
    const sound = createSound({}, storage);
    assert.equal(sound.enabled, false, 'sound is opt-in');
    sound.setEnabled(true); sound.play('cannon'); sound.unlock(); sound.setMusic(false);
    assert.equal(store.get('towerRush.sound'), 'on'); assert.equal(store.get('towerRush.music'), 'off');
    assert.equal(createSound({}, storage).enabled, true, 'setting persists');
    const played = [], fake = {play: n => played.push(n), setIntensity() {}};
    const g = createGame(level); attachSound(g, fake);
    g.build(0, 0); g.startWave(); g.runWave();
    for (const n of ['waveStart', 'arrow', 'hitArrow', 'death', 'coin', 'leak', 'waveClear']) assert.ok(played.includes(n), n);
  });
  console.log(`PASS: simulation (${passed} checks): economy, guards, targeting, losses, victory, auto waves, events, fixed timestep, RNG, balance targets, damage types, shields, flying, soldiers, rally, specializations, spells, splitting, healing, enrage, difficulty, early call, particles, sound.`);

  // ---------------------------------------------------------------- Part 2: UI with a fake DOM
  const before = passed;
  const arcs = [];
  const context = new Proxy({}, {get: (_, key) => key === 'createRadialGradient' ? () => ({addColorStop() {}}) : key === 'arc' ? (...args) => arcs.push(args) : () => {}, set: () => true});
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {id, innerHTML: '', textContent: '', style: {}, hidden: false, offsetWidth: 238, offsetHeight: 240, focus() {}, closest() { return null; },
      classList: {toggle() {}}, setAttribute() {}, querySelector() { return element(id + ' child'); }, getContext() { return context; },
      getBoundingClientRect() { return {left: 0, top: 0, width: 1100, height: 720}; }});
    return elements.get(id);
  }
  const document = {querySelector: element, querySelectorAll: () => [], createElement: () => element('terrain'), addEventListener() {}};
  const app = createApp({document, window: {addEventListener() {}}, level});
  const $ = element, canvas = element('#game'), game = app.game;
  const click = (x, y) => canvas.onclick({clientX: x, clientY: y});

  test('canvas click builds; panel buttons upgrade and sell', () => {
    app.draw();
    click(143, 402);
    assert.equal(game.gold, 190); assert.equal(game.towers.length, 1);
    $('#upgrade').onclick(); assert.equal(game.towers[0].level, 2); assert.equal(game.gold, 134);
    $('#sell').onclick(); assert.equal(game.towers.length, 0); assert.equal(game.gold, 209);
  });

  test('restart resets the game', () => {
    $('#restart').onclick();
    assert.equal(game.gold, level.startGold); assert.equal(game.wave, 0); assert.equal(game.towers.length, 0);
  });

  test('right-click on a tower roof opens the action menu', () => {
    click(143, 402);
    canvas.oncontextmenu({clientX: 143, clientY: 345, preventDefault() {}});
    assert.equal(app.ui.menuSite, 0); assert.equal($('#towerMenu').hidden, false);
    $('#menuUpgrade').onclick();
    assert.equal(game.towers[0].level, 2); assert.equal(game.towerRange(game.towers[0]), 155);
    $('#menuTarget').onclick(); assert.equal(game.towers[0].target, 'strong');
    $('#menuTarget').onclick(); assert.equal(game.towers[0].target, 'last');
    $('#menuTarget').onclick(); assert.equal(game.towers[0].target, 'close');
    game.gold = 0; app.refresh();
    assert.equal($('#menuUpgrade').disabled, true);
    $('#menuUpgrade').onclick(); assert.equal(game.towers[0].level, 2, 'insufficient gold cannot upgrade');
  });

  test('range previews: selected tower, upgrade preview, hovered plot', () => {
    arcs.length = 0;
    app.ui.hoverSite = app.siteAt({x: 298, y: 285}); app.ui.upgradePreview = true; app.draw();
    assert.ok(arcs.some(a => a[0] === 143 && a[1] === 402 && a[2] === 155), 'selected tower actual range');
    assert.ok(arcs.some(a => a[0] === 143 && a[2] === 170), 'upgrade preview radius');
    assert.ok(arcs.some(a => a[0] === 298 && a[1] === 285 && a[2] === 140), 'independent hovered build radius');
    app.ui.hoverSite = -1; app.ui.upgradePreview = false;
  });

  test('side panel is not rebuilt when nothing it shows changed (keeps hover and focus)', () => {
    game.gold = 0; app.refresh();
    const handler = $('#upgrade').onclick;
    game.kills += 5; app.refresh(); app.refresh();
    assert.equal($('#upgrade').onclick, handler, 'upgrade button kept');
    game.gold = 1e5; app.refresh();
    assert.notEqual($('#upgrade').onclick, handler, 'rebuilt when upgrade becomes affordable');
  });

  test('dismantle from the menu closes it', () => {
    $('#menuSell').onclick();
    assert.equal(game.towers.length, 0); assert.equal($('#towerMenu').hidden, true);
  });

  test('wave counter and level text come from level data', () => {
    $('#restart').onclick();
    assert.equal($('#wave').innerHTML, `0<span>/${level.waves.length}</span>`);
    assert.equal($('#mapName').textContent, level.name);
  });

  test('auto-wave toggle and the main loop', () => {
    $('#restart').onclick();
    game.wave = 1; $('#autoWave').onclick(); assert.equal(game.autoWave, true);
    const delay = level.autoWaveDelay * 10;
    for (let i = 0; i < delay - 10; i++) app.tick(.1);
    assert.equal(game.wave, 1, 'still counting down');
    for (let i = 0; i < 12; i++) app.tick(.1);
    assert.equal(game.wave, 2, 'launched after the countdown');
    app.ui.paused = true; const t = game.time; app.tick(.1); assert.equal(game.time, t, 'paused');
  });

  test('specialization choice, barracks rally mode, spells from the UI', () => {
    $('#restart').onclick();
    game.gold = 5000;
    click(143, 402); const t = game.towers[0];
    $('#upgrade').onclick(); $('#upgrade').onclick();
    assert.equal(t.level, 3);
    assert.ok($('#specA').onclick && $('#specB').onclick, 'spec choices shown at level 3');
    $('#specB').onclick(); assert.equal(t.spec, 1); assert.equal(t.level, 4);
    $('#sell').onclick();
    // Barracks: rally mode then click the road.
    app.ui.choice = 4; click(143, 402);
    const b = game.towers[0]; assert.ok(game.isBarracks(b));
    $('#target').onclick(); assert.equal(app.ui.mode.kind, 'rally');
    const p = game.path.pointAt(140);
    app.useMode({x: 500, y: 20}); assert.equal(app.ui.mode.kind, 'rally', 'invalid point keeps rally mode');
    const [sx, sy] = game.sites[0]; let q = null;
    for (let d = 0; d < game.path.total; d += 5) { const pt = game.path.pointAt(d); if (Math.hypot(pt.x - sx, pt.y - sy) < game.towerRange(b) - 5) { q = pt; break; } }
    app.useMode(q); assert.equal(app.ui.mode, null); assert.equal(b.rally.x, q.x);
    // Spells: armed only when ready, cast with a click, cancelled by Esc.
    game.spellCooldowns.meteor = 5; app.armSpell('meteor'); assert.equal(app.ui.mode, null, 'cooling down');
    game.spellCooldowns.meteor = 0; app.armSpell('meteor'); assert.equal(app.ui.mode.id, 'meteor');
    app.useMode({x: p.x, y: p.y}); assert.equal(app.ui.mode, null); assert.equal(game.meteors.length, 3);
    app.armSpell('militia'); app.cancelMode(); assert.equal(app.ui.mode, null);
  });

  test('wave preview and difficulty from data', () => {
    $('#restart').onclick();
    assert.ok($('#wavePreview').innerHTML.includes('Goblin'), 'preview lists the next wave');
    assert.ok($('#mapDifficulty').innerHTML.includes('SOLDIER'));
    assert.ok($('#guideCodex').innerHTML.includes('Troll Warlord'));
    const hard = createApp({document, window: {addEventListener() {}}, level, difficulty: 'legend'});
    assert.equal(hard.game.difficulty, 'legend'); assert.ok(hard.game.spellCooldowns.meteor > 0);
  });
  console.log(`PASS: UI (${passed - before} checks): build/upgrade/sell, restart, roof hit testing, context menu, gold guards, range previews, stable panel, level text, main loop, specializations, rally mode, spells, wave preview, difficulty.`);
})().catch(err => { console.error(err); process.exit(1); });
