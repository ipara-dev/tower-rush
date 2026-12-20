// Pure game simulation: no DOM, canvas, audio or Math.random.
// The UI and renderers read the state and listen to events.
import {TOWER_TYPES, TOWER_RULES, TOWER_SPECS, TARGET_MODES, SPELLS} from '../data/towers.js';
import {ENEMY_TYPES, DIFFICULTIES} from '../data/enemies.js';
import {createPath} from './path.js';
import {createRng} from './rng.js';
import {createEmitter} from './events.js';
import {computeDamage} from './combat.js';

export const TICK = 1 / 60;          // fixed simulation step, in seconds
const MAX_STEPS_PER_ADVANCE = 30;    // avoids a spiral of death after a long frame
const SOLDIER_SPEED = 95, ENGAGE_RADIUS = 52, LEASH = 80, MELEE_REACH = 17;

// Compile authored wave groups into a time-sorted spawn queue.
export function compileWave(wave) {
  const queue = [];
  for (const grp of wave.groups) for (let i = 0; i < grp.count; i++) queue.push({t: (grp.at ?? 0) + i * (grp.every ?? 1), kind: grp.enemy});
  return queue.sort((a, b) => a.t - b.t);
}

export function createGame(level, {seed = 1, difficulty = 'soldier', towerTypes = TOWER_TYPES, enemyTypes = ENEMY_TYPES, rules = TOWER_RULES,
  specs = TOWER_SPECS, spells = SPELLS} = {}) {
  const events = createEmitter();
  const path = createPath(level.path);
  const sites = level.sites;
  const diff = DIFFICULTIES[difficulty] ?? DIFFICULTIES.soldier;
  const waves = level.waves.map(w => ({...w, queue: compileWave(w)}));
  let accumulator = 0, nextId = 1;

  const game = {
    level, path, sites, events, towerTypes, enemyTypes, rules, specs, spells, difficulty, diff,
    waveCount: waves.length, waves,
    on: events.on,
  };
  const emit = (type, data) => events.emit(type, data);
  const changed = () => emit('change');

  function reset() {
    Object.assign(game, {
      rng: createRng(seed),
      towers: [], enemies: [], shots: [], soldiers: [], zones: [], meteors: [],
      gold: Math.round(level.startGold * diff.gold), lives: Math.max(1, Math.round(level.lives * diff.lives)),
      wave: 0, active: false, ended: false, won: false,
      queue: [], queueIndex: 0, spawnLeft: 0, waveTime: 0,
      kills: 0, waveTotal: 0, autoWave: false, intermission: 0, time: 0,
      spellCooldowns: Object.fromEntries(Object.entries(spells).map(([id, s]) => [id, diff.spellsOnCooldown ? s.cooldown : s.firstCooldown ?? 0])),
      seen: new Set(),
    });
    accumulator = 0;
    emit('reset', {});
    changed();
  }

  // ---- Tower stats -------------------------------------------------------------
  const tspec = t => towerTypes[t.type];
  const specOf = t => t.spec === null || t.spec === undefined ? null : specs[t.type][t.spec];
  game.specOf = specOf;
  game.towerAt = site => game.towers.find(t => t.site === site);
  game.isBarracks = t => !!tspec(t).soldiers;
  game.towerRange = t => tspec(t).range + (Math.min(t.level, rules.maxLevel) - 1) * rules.rangePerLevel + (specOf(t)?.range ?? 0);
  game.towerDamage = t => tspec(t).damage * (1 + (Math.min(t.level, rules.maxLevel) - 1) * rules.damagePerLevel) * (specOf(t)?.damageMult ?? 1);
  game.towerInterval = t => tspec(t).rate / (1 + (Math.min(t.level, rules.maxLevel) - 1) * rules.ratePerLevel) * (specOf(t)?.rateMult ?? 1);
  game.upgradeCost = t => t.level >= rules.maxLevel ? Infinity : Math.round(tspec(t).cost * rules.upgradeCostFactor * t.level);
  game.specCost = (t, i) => specs[t.type][i].cost;
  game.refundValue = t => Math.floor(t.spent * rules.refund);
  game.canUpgrade = t => !!t && game.towers.includes(t) && !game.ended && t.level < rules.maxLevel && game.gold >= game.upgradeCost(t);
  game.canSpecialize = (t, i) => !!t && game.towers.includes(t) && !game.ended && t.level === rules.maxLevel && t.spec === null && game.gold >= game.specCost(t, i);
  game.remaining = () => game.spawnLeft + game.enemies.filter(e => e.hp > 0 && !e.escaped).length;
  game.nextWave = () => waves[game.wave] ?? null;
  game.slowOf = t => specOf(t)?.slow ?? tspec(t).projectile?.slow?.[Math.min(t.level, rules.maxLevel) - 1] ?? 0;
  game.splashOf = t => specOf(t)?.splash ?? tspec(t).projectile?.splash ?? 0;

  function soldierStats(t) {
    const s = tspec(t).soldiers, i = Math.min(t.level, rules.maxLevel) - 1, sp = specOf(t) ?? {};
    return {
      count: sp.soldierCount ?? s.count,
      hp: Math.round(s.hp[i] * (sp.soldierHp ?? 1)),
      damage: s.damage[i] * (sp.soldierDamage ?? 1),
      armor: Math.min(.8, s.armor[i] + (sp.soldierArmor ?? 0)),
      rate: s.rate, respawn: s.respawn, ranged: sp.ranged ?? null,
    };
  }
  game.soldierStats = soldierStats;

  // ---- Barracks soldiers ---------------------------------------------------------
  function nearestPathPoint(x, y) {
    let best = null, bestD = Infinity;
    for (let d = 0; d <= path.total; d += 4) { const p = path.pointAt(d); const dist = Math.hypot(p.x - x, p.y - y); if (dist < bestD) { bestD = dist; best = p; } }
    return best;
  }
  const SLOTS = {1: [[0, 0]], 2: [[-10, 0], [10, 0]], 3: [[0, -11], [-11, 9], [11, 9]]};
  function slotPositions(center, count) { return (SLOTS[count] ?? SLOTS[3]).map(([dx, dy]) => ({x: center.x + dx, y: center.y + dy})); }

  function syncSoldiers(t, heal = false) {
    const st = soldierStats(t), homes = slotPositions(t.rally, st.count);
    let mine = game.soldiers.filter(s => s.towerId === t.id);
    // Drop extras (e.g. Rangers use two soldiers), add missing ones.
    for (const s of mine.slice(st.count)) removeSoldier(s);
    mine = mine.slice(0, st.count);
    for (let i = mine.length; i < st.count; i++) {
      const [sx, sy] = sites[t.site];
      const s = {id: nextId++, towerId: t.id, kind: st.ranged ? 'ranger' : 'soldier', x: sx, y: sy, hp: st.hp, max: st.hp, dead: false, respawn: 0, cool: 0, rangedCool: 0, target: null};
      game.soldiers.push(s); mine.push(s);
    }
    mine.forEach((s, i) => {
      Object.assign(s, {homeX: homes[i].x, homeY: homes[i].y, damage: st.damage, armor: st.armor, rate: st.rate, ranged: st.ranged, kind: st.ranged ? 'ranger' : 'soldier'});
      if (heal || s.max !== st.hp) { s.max = st.hp; if (!s.dead) s.hp = st.hp; }
    });
  }
  function removeSoldier(s) {
    if (s.target?.blocker === s) s.target.blocker = null;
    game.soldiers = game.soldiers.filter(x => x !== s);
  }
  function killSoldier(s) {
    if (s.target?.blocker === s) s.target.blocker = null;
    s.target = null;
    if (s.life !== undefined) { game.soldiers = game.soldiers.filter(x => x !== s); emit('soldierDied', {soldier: s}); return; }
    s.dead = true; s.hp = 0;
    const t = game.towers.find(x => x.id === s.towerId);
    s.respawn = t ? soldierStats(t).respawn : 0;
    emit('soldierDied', {soldier: s});
  }

  game.setRally = (t, x, y) => {
    if (!t || !game.isBarracks(t) || game.ended) return false;
    const [sx, sy] = sites[t.site];
    if (Math.hypot(x - sx, y - sy) > game.towerRange(t) || path.distanceTo(x, y) > 32) return false;
    t.rally = {x, y};
    for (const s of game.soldiers) if (s.towerId === t.id && s.target) { if (s.target.blocker === s) s.target.blocker = null; s.target = null; }
    syncSoldiers(t);
    emit('rally', {tower: t});
    changed();
    return true;
  };
  game.canRallyAt = (t, x, y) => {
    const [sx, sy] = sites[t.site];
    return Math.hypot(x - sx, y - sy) <= game.towerRange(t) && path.distanceTo(x, y) <= 32;
  };

  // ---- Player commands -----------------------------------------------------------
  game.build = (site, type) => {
    if (game.ended || site < 0 || site >= sites.length || game.towerAt(site)) return {ok: false, reason: 'blocked'};
    const cost = towerTypes[type].cost;
    if (game.gold < cost) return {ok: false, reason: 'gold', missing: cost - game.gold};
    game.gold -= cost;
    const tower = {id: nextId++, site, type, level: 1, spec: null, spent: cost, cool: rules.firstShotDelay, target: TARGET_MODES[0], aim: undefined, pulseCool: 0};
    if (towerTypes[type].soldiers) {
      const [sx, sy] = sites[site], p = nearestPathPoint(sx, sy);
      const d = Math.hypot(p.x - sx, p.y - sy), r = towerTypes[type].range * .85;
      tower.rally = d <= r ? p : {x: sx + (p.x - sx) / d * r, y: sy + (p.y - sy) / d * r};
    }
    game.towers.push(tower);
    if (tower.rally) syncSoldiers(tower, true);
    emit('built', {tower});
    changed();
    return {ok: true, tower};
  };

  game.upgrade = t => {
    if (!game.canUpgrade(t)) return false;
    const cost = game.upgradeCost(t);
    game.gold -= cost; t.spent += cost; t.level++;
    if (game.isBarracks(t)) syncSoldiers(t, true);
    emit('upgraded', {tower: t});
    changed();
    return true;
  };

  game.specialize = (t, i) => {
    if (!game.canSpecialize(t, i)) return false;
    const cost = game.specCost(t, i);
    game.gold -= cost; t.spent += cost; t.spec = i; t.level = rules.maxLevel + 1;
    if (game.isBarracks(t)) syncSoldiers(t, true);
    emit('specialized', {tower: t, spec: specs[t.type][i]});
    emit('upgraded', {tower: t});
    changed();
    return true;
  };

  game.sell = t => {
    if (!t || !game.towers.includes(t) || game.ended) return 0;
    const refund = game.refundValue(t);
    game.gold += refund;
    for (const s of game.soldiers.filter(s => s.towerId === t.id)) removeSoldier(s);
    game.towers = game.towers.filter(x => x !== t);
    emit('sold', {tower: t, refund});
    changed();
    return refund;
  };

  game.cycleTarget = t => {
    if (!t || game.ended || game.isBarracks(t)) return;
    t.target = TARGET_MODES[(TARGET_MODES.indexOf(t.target) + 1) % TARGET_MODES.length];
    changed();
  };

  game.earlyBonus = () => game.autoWave && !game.active && game.wave > 0 && !game.ended && game.intermission > 0
    ? Math.round(game.intermission * (level.earlyCallGold ?? 0)) : 0;

  game.startWave = () => {
    if (game.active || game.ended || game.wave >= game.waveCount) return false;
    const bonus = game.earlyBonus();
    if (bonus > 0) { game.gold += bonus; emit('earlyCall', {bonus}); }
    game.intermission = 0;
    game.wave++;
    game.active = true;
    game.queue = waves[game.wave - 1].queue;
    game.queueIndex = 0;
    game.waveTime = 0;
    game.spawnLeft = game.queue.length;
    game.waveTotal = game.spawnLeft;
    emit('waveStarted', {wave: game.wave});
    changed();
    return true;
  };

  game.setAutoWave = on => {
    game.autoWave = on;
    if (on && !game.active && game.wave > 0 && !game.ended) game.intermission = level.autoWaveDelay;
    changed();
  };

  // ---- Spells ----------------------------------------------------------------------
  game.canCastAt = (id, x, y) => {
    if (id === 'militia') return path.distanceTo(x, y) <= spells.militia.radius;
    return x >= 0 && y >= 0 && x <= level.size.w && y <= level.size.h;
  };
  game.castSpell = (id, x, y) => {
    const s = spells[id];
    if (!s || game.ended || game.spellCooldowns[id] > 0) return {ok: false, reason: 'cooldown'};
    if (!game.canCastAt(id, x, y)) return {ok: false, reason: 'target'};
    game.spellCooldowns[id] = s.cooldown;
    if (id === 'meteor') {
      for (let i = 0; i < s.meteors; i++) {
        const a = game.rng.next() * Math.PI * 2, r = Math.sqrt(game.rng.next()) * s.radius * .6;
        game.meteors.push({id: nextId++, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, t: .7 + i * .22, total: .7 + i * .22});
      }
    }
    if (id === 'militia') {
      const p = nearestPathPoint(x, y);
      slotPositions(p, s.count).forEach(h => game.soldiers.push({id: nextId++, towerId: null, kind: 'militia', x: h.x, y: h.y - 30, homeX: h.x, homeY: h.y,
        hp: s.hp, max: s.hp, damage: s.damage, armor: .1, rate: 1, cool: 0, target: null, dead: false, life: s.life, ranged: null}));
    }
    emit('spellCast', {id, x, y});
    changed();
    return {ok: true};
  };

  // ---- Simulation helpers ----------------------------------------------------------
  function spawn(kind, d = 0, parent = null) {
    const type = enemyTypes[kind], w = waves[Math.max(0, game.wave - 1)];
    const max = w.baseHp * type.hpMult * diff.hp;
    const enemy = {id: nextId++, kind, d, hp: max, max, speed: type.speed * diff.speed, slowAmt: 0, slowTime: 0, frozen: 0, hexTime: 0, hexMult: 1, shredTime: 0, shred: 0,
      shield: (type.shieldPool ?? 0) * max, shieldMax: (type.shieldPool ?? 0) * max, flying: !!type.flying, blocker: null, attackCool: 0, healCool: type.heal?.every ?? 0,
      enraged: false, phase: game.queueIndex, x: 0, y: 0};
    Object.assign(enemy, path.pointAt(d));
    game.enemies.push(enemy);
    if (!game.seen.has(kind)) { game.seen.add(kind); emit('newEnemy', {kind}); }
    emit('spawned', {enemy, parent});
    return enemy;
  }

  // Apply damage and handle the boss enrage threshold. Returns the damage dealt.
  function hurt(e, amount, type, opts = {}) {
    if (e.hp <= 0) return 0;
    const {damage, shieldHit} = computeDamage(e, enemyTypes[e.kind], amount, type, opts);
    if (shieldHit) { e.shield -= shieldHit; if (e.shield <= 0) { e.shield = 0; emit('shieldBroken', {enemy: e}); } }
    e.hp -= damage;
    const enr = enemyTypes[e.kind].enrage;
    if (enr && !e.enraged && e.hp > 0 && e.hp <= e.max * enr.at) {
      e.enraged = true;
      for (let i = 0; i < enr.summon.count; i++) spawn(enr.summon.kind, Math.max(0, e.d - 12 - i * 9), e);
      emit('enraged', {enemy: e});
    }
    return damage;
  }
  game.hurt = hurt;

  const canHit = (t, e) => !e.flying || tspec(t).air;
  function pickTargets(t, count = 1) {
    const [sx, sy] = sites[t.site], range = game.towerRange(t), minR = specOf(t)?.minRange ?? 0;
    const dist = e => Math.hypot(e.x - sx, e.y - sy);
    const targets = game.enemies.filter(e => e.hp > 0 && canHit(t, e) && dist(e) < range && dist(e) >= minR);
    targets.sort((a, b) => t.target === 'strong' ? b.hp - a.hp : t.target === 'last' ? a.d - b.d : t.target === 'close' ? dist(a) - dist(b) : b.d - a.d);
    return targets.slice(0, count);
  }

  function fire(t, e, source = {}) {
    const [sx, sy] = sites[t.site], sp = specOf(t);
    let damage = source.damage ?? game.towerDamage(t), crit = false;
    if (sp?.crit && game.rng.next() < sp.crit.chance) { damage *= sp.crit.mult; crit = true; }
    const shot = {id: nextId++, x: source.x ?? sx, y: source.y ?? sy - 35, enemy: e, tx: e.x, ty: e.y, type: t.type, towerId: t.id, spec: sp?.id ?? null,
      damage, crit, life: 3, speed: sp?.projectileSpeed ?? tspec(t).projectile.speed, ranger: !!source.ranger};
    game.shots.push(shot);
    emit('shot', {shot, tower: t, ranger: !!source.ranger, soldier: source.soldier});
    return shot;
  }

  function impact(s) {
    const t = game.towers.find(x => x.id === s.towerId), proto = towerTypes[s.type];
    const sp = s.spec ? specs[s.type].find(x => x.id === s.spec) : null;
    const dmgType = s.ranger ? 'physical' : proto.damageType;
    const splash = s.ranger ? 0 : sp?.splash ?? proto.projectile.splash ?? 0;
    let hit = null;
    if (splash) {
      const falloff = proto.projectile.falloff ?? 0;
      for (const e of game.enemies) {
        if (e.flying || e.hp <= 0) continue;
        const d = Math.hypot(e.x - s.tx, e.y - s.ty);
        if (d < splash) hurt(e, s.damage * (1 - falloff * d / splash), dmgType, {splash: true});
      }
      if (sp?.fire) game.zones.push({id: nextId++, x: s.tx, y: s.ty, radius: sp.fire.radius, dps: sp.fire.dps, time: sp.fire.time, max: sp.fire.time});
    } else {
      let target = s.enemy;
      if (!(target.hp > 0) || target.escaped) {
        // Retarget to the closest enemy near the impact point instead of wasting the shot.
        target = game.enemies.filter(e => e.hp > 0 && (!e.flying || proto.air || s.ranger) && Math.hypot(e.x - s.tx, e.y - s.ty) < 45)
          .sort((a, b) => Math.hypot(a.x - s.tx, a.y - s.ty) - Math.hypot(b.x - s.tx, b.y - s.ty))[0];
      }
      if (target) {
        hit = target;
        let dmg = s.damage;
        if (sp?.shatter && (target.slowTime > 0 || target.frozen > 0)) dmg *= sp.shatter;
        hurt(target, dmg, dmgType);
        const slow = s.ranger || !t ? 0 : game.slowOf(t);
        if (slow) { target.slowAmt = Math.max(target.slowTime > 0 ? target.slowAmt : 0, slow); target.slowTime = proto.projectile.slowTime ?? 2; }
        if (sp?.hex) { target.hexTime = sp.hex.time; target.hexMult = sp.hex.mult; }
        if (sp?.shred) { target.shredTime = sp.shred.time; target.shred = sp.shred.amount; }
        if (sp?.chain) {
          const points = [{x: target.x, y: target.y}], done = new Set([target]);
          let from = target, dmgNow = s.damage;
          for (let j = 0; j < sp.chain.jumps; j++) {
            const next = game.enemies.filter(e => e.hp > 0 && !done.has(e) && Math.hypot(e.x - from.x, e.y - from.y) < sp.chain.range)
              .sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y))[0];
            if (!next) break;
            dmgNow *= sp.chain.falloff; hurt(next, dmgNow, 'magic'); done.add(next); points.push({x: next.x, y: next.y}); from = next;
          }
          if (points.length > 1) emit('chain', {points, tower: t});
        }
      }
    }
    emit('impact', {shot: s, hit, splash});
  }

  // Advance by exactly dt seconds. Tests and the balance bot call this directly.
  game.step = dt => {
    game.time += dt;
    if (game.ended) return;

    for (const id in game.spellCooldowns) if (game.spellCooldowns[id] > 0) {
      game.spellCooldowns[id] = Math.max(0, game.spellCooldowns[id] - dt);
      if (game.spellCooldowns[id] === 0) emit('spellReady', {id});
    }

    if (game.autoWave && !game.active && game.wave > 0 && game.intermission > 0) {
      game.intermission -= dt;
      if (game.intermission <= 0) game.startWave();
    }

    // Spawning
    if (game.active) {
      game.waveTime += dt;
      while (game.queueIndex < game.queue.length && game.queue[game.queueIndex].t <= game.waveTime) {
        spawn(game.queue[game.queueIndex].kind);
        game.queueIndex++; game.spawnLeft--;
      }
    }

    // Enemy status, healing and movement
    for (const e of game.enemies) {
      if (e.hp <= 0) continue; // killed outside the step; bounty is handled below
      const type = enemyTypes[e.kind];
      e.slowTime = Math.max(0, e.slowTime - dt); if (!e.slowTime) e.slowAmt = 0;
      e.frozen = Math.max(0, e.frozen - dt); e.hexTime = Math.max(0, e.hexTime - dt); e.shredTime = Math.max(0, e.shredTime - dt);
      if (type.heal) {
        e.healCool -= dt;
        if (e.healCool <= 0) {
          e.healCool = type.heal.every;
          const healed = game.enemies.filter(o => o.hp > 0 && o.hp < o.max && Math.hypot(o.x - e.x, o.y - e.y) < type.heal.radius);
          for (const o of healed) o.hp = Math.min(o.max, o.hp + o.max * type.heal.amount);
          emit('heal', {enemy: e, targets: healed});
        }
      }
      const blocked = e.blocker && !e.blocker.dead && Math.hypot(e.blocker.x - e.x, e.blocker.y - e.y) < MELEE_REACH + 4;
      e.blocked = !!blocked;
      if (blocked || e.frozen > 0) continue;
      const speed = e.speed * (e.enraged ? type.enrage.speed : 1) * (1 - e.slowAmt);
      e.d += speed * dt;
      Object.assign(e, path.pointAt(e.d));
      if (e.d >= path.total) {
        e.escaped = true;
        if (e.blocker) { e.blocker.target = null; e.blocker = null; }
        game.lives = Math.max(0, game.lives - type.leak);
        emit('leak', {enemy: e});
        changed();
      }
    }
    game.enemies = game.enemies.filter(e => !e.escaped);
    if (!game.lives) {
      game.ended = true; game.active = false;
      emit('defeat', {wave: game.wave});
      changed();
      return;
    }

    // Soldiers: respawn, find enemies, walk, fight
    for (const t of game.towers) if (game.isBarracks(t)) {
      for (const s of game.soldiers) if (s.towerId === t.id && s.dead) {
        s.respawn -= dt;
        if (s.respawn <= 0) { const [sx, sy] = sites[t.site]; Object.assign(s, {dead: false, hp: s.max, x: sx, y: sy, target: null}); emit('soldierSpawned', {soldier: s}); }
      }
    }
    for (const s of [...game.soldiers]) {
      if (s.dead) continue;
      if (s.life !== undefined) { s.life -= dt; if (s.life <= 0) { if (s.target?.blocker === s) s.target.blocker = null; game.soldiers = game.soldiers.filter(x => x !== s); emit('soldierExpired', {soldier: s}); continue; } }
      if (s.target && (s.target.hp <= 0 || s.target.escaped || Math.hypot(s.target.x - s.homeX, s.target.y - s.homeY) > LEASH)) {
        if (s.target.blocker === s) s.target.blocker = null;
        s.target = null;
      }
      if (!s.target) {
        const near = game.enemies.filter(e => e.hp > 0 && !e.flying && enemyTypes[e.kind].melee && Math.hypot(e.x - s.homeX, e.y - s.homeY) < ENGAGE_RADIUS);
        const free = near.filter(e => !e.blocker).sort((a, b) => b.d - a.d)[0];
        const pick = free ?? near.sort((a, b) => b.d - a.d)[0];
        if (pick) { s.target = pick; if (!pick.blocker) pick.blocker = s; }
      }
      const goal = s.target ?? {x: s.homeX, y: s.homeY};
      const dx = goal.x - s.x, dy = goal.y - s.y, dist = Math.hypot(dx, dy), reach = s.target ? MELEE_REACH - 3 : 1;
      if (dist > reach) { const m = Math.min(dist - reach, SOLDIER_SPEED * dt); s.x += dx / dist * m; s.y += dy / dist * m; s.moving = true; }
      else s.moving = false;
      s.cool -= dt;
      if (s.target && dist <= MELEE_REACH) {
        if (s.cool <= 0) { s.cool = s.rate; hurt(s.target, s.damage, 'physical'); emit('soldierHit', {soldier: s, enemy: s.target}); }
      } else if (!s.target) {
        if (!s.moving) s.hp = Math.min(s.max, s.hp + s.max * .08 * dt);
        if (s.ranged) {
          s.rangedCool = (s.rangedCool ?? 0) - dt;
          const tower = game.towers.find(x => x.id === s.towerId);
          if (s.rangedCool <= 0 && tower) {
            const e = game.enemies.filter(e => e.hp > 0 && Math.hypot(e.x - s.x, e.y - s.y) < s.ranged.range).sort((a, b) => b.d - a.d)[0];
            if (e) { s.rangedCool = s.ranged.rate; fire({...tower, type: 0, id: tower.id, spec: null}, e, {damage: s.ranged.damage, x: s.x, y: s.y - 12, ranger: true, soldier: s}); }
          }
        }
      }
    }
    // Blocked enemies strike back at their blocker
    for (const e of game.enemies) {
      const melee = enemyTypes[e.kind].melee;
      const blocker = e.blocker;
      if (!e.blocked || !melee || e.frozen > 0 || !blocker || blocker.dead) continue;
      e.attackCool -= dt;
      if (e.attackCool > 0) continue;
      e.attackCool = melee.rate;
      const victims = melee.splash ? game.soldiers.filter(s => !s.dead && Math.hypot(s.x - blocker.x, s.y - blocker.y) < melee.splash) : [blocker];
      for (const v of victims) { if (v.dead) continue; v.hp -= melee.damage * (1 - (v.armor ?? 0)); if (v.hp <= 0) killSoldier(v); }
      emit('enemyAttack', {enemy: e, splash: !!melee.splash});
    }

    // Towers
    for (const t of game.towers) {
      if (game.isBarracks(t)) continue;
      const sp = specOf(t);
      if (sp?.pulse) {
        t.pulseCool -= dt;
        if (t.pulseCool <= 0) {
          const [sx, sy] = sites[t.site], r = game.towerRange(t);
          const caught = game.enemies.filter(e => e.hp > 0 && Math.hypot(e.x - sx, e.y - sy) < r);
          if (caught.length) {
            t.pulseCool = sp.pulse.every;
            for (const e of caught) { e.frozen = Math.max(e.frozen, sp.pulse.freeze * (e.kind === 'boss' ? .5 : 1)); hurt(e, sp.pulse.damage, 'magic'); }
            emit('pulse', {tower: t, enemies: caught});
          }
        }
      }
      t.cool -= dt;
      if (t.cool > 0) continue;
      const targets = pickTargets(t, sp?.multishot ?? 1);
      if (!targets.length) continue;
      const [sx, sy] = sites[t.site];
      t.cool = game.towerInterval(t);
      t.aim = Math.atan2(targets[0].y - sy, targets[0].x - sx);
      for (const e of targets) fire(t, e);
    }

    // Projectiles
    for (const s of game.shots) {
      s.life -= dt;
      if (s.enemy.hp > 0 && !s.enemy.escaped) { s.tx = s.enemy.x; s.ty = s.enemy.y; }
      const dx = s.tx - s.x, dy = s.ty - s.y, dist = Math.hypot(dx, dy), v = s.speed;
      if (dist < v * dt) { s.life = 0; impact(s); }
      else { s.x += dx / dist * v * dt; s.y += dy / dist * v * dt; }
    }
    game.shots = game.shots.filter(s => s.life > 0);

    // Burning ground and meteors
    for (const z of game.zones) {
      z.time -= dt;
      for (const e of game.enemies) if (!e.flying && Math.hypot(e.x - z.x, e.y - z.y) < z.radius) hurt(e, z.dps * dt, 'magic');
    }
    game.zones = game.zones.filter(z => z.time > 0);
    for (const m of game.meteors) {
      m.t -= dt;
      if (m.t > 0) continue;
      const sp = spells.meteor;
      for (const e of game.enemies) { const d = Math.hypot(e.x - m.x, e.y - m.y); if (d < sp.splash) hurt(e, sp.damage * (1 - .5 * d / sp.splash), 'true'); }
      emit('meteorImpact', {meteor: m});
    }
    game.meteors = game.meteors.filter(m => m.t > 0);

    // Deaths, bounties and splitting
    let killed = false;
    for (const e of [...game.enemies]) if (e.hp <= 0 && !e.dead) {
      e.dead = true;
      game.kills++;
      const type = enemyTypes[e.kind];
      game.gold += Math.round(type.bounty * diff.bounty);
      if (e.blocker) { e.blocker.target = null; e.blocker = null; }
      killed = true;
      emit('killed', {enemy: e});
      if (type.splits) for (let i = 0; i < type.splits.count; i++) spawn(type.splits.into, Math.max(0, e.d - i * 7), e);
    }
    if (killed) { game.enemies = game.enemies.filter(e => e.hp > 0); changed(); }

    if (game.active && !game.spawnLeft && !game.enemies.length) {
      const w = waves[game.wave - 1];
      game.active = false;
      game.intermission = level.autoWaveDelay;
      game.gold += w.bonus;
      if (game.wave === game.waveCount) {
        game.ended = true; game.won = true;
        emit('victory', {lives: game.lives});
      } else emit('waveCleared', {wave: game.wave, bonus: w.bonus});
      changed();
    }
  };

  // Advance by real (already speed-scaled) time using fixed ticks. Returns how many ticks ran.
  game.advance = dt => {
    accumulator = Math.min(accumulator + dt, TICK * MAX_STEPS_PER_ADVANCE);
    let steps = 0;
    // The small epsilon stops float drift from dropping a tick (e.g. 2.4 frames of 1/144 s per tick).
    while (accumulator >= TICK - 1e-9) { game.step(TICK); accumulator -= TICK; steps++; }
    return steps;
  };

  // Run until the current wave is over (or a step limit), for tests and bots.
  game.runWave = (dt = .05, maxSteps = 40000, onStep) => {
    for (let i = 0; i < maxSteps && game.active; i++) { game.step(dt); onStep?.(i); }
  };

  game.reset = reset;
  reset();
  return game;
}
