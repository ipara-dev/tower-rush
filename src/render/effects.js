// Visual-only particle system: bounded, time-based emission. Not part of the simulation.
import {ellipse} from './shapes.js';

export const MAX_PARTICLES = 850;

export function createEffects(towerTypes) {
  let particles = [];
  const emission = new WeakMap(); // shot -> accumulated emission time

  function particle(p) { if (particles.length >= MAX_PARTICLES) return; particles.push({vx: 0, vy: 0, gravity: 0, size: 2, kind: 'spark', ...p, maxLife: p.life}); }
  function burst(x, y, color, n) { for (let i = 0; i < n; i++) particle({x, y, vx: (Math.random() - .5) * 110, vy: (Math.random() - .5) * 110, life: .3 + Math.random() * .35, color}); }
  function ring(x, y, color, radius) { particle({x, y, color, size: radius, life: .45, kind: 'ring'}); }

  // Jagged lightning between points; re-randomised per call so each bolt looks different.
  function bolt(points, color = '#d9c6ff', life = .28) {
    const jag = [];
    points.forEach((q, i) => {
      if (i) { const a = points[i - 1]; for (let k = 1; k < 4; k++) jag.push({x: a.x + (q.x - a.x) * k / 4 + (Math.random() - .5) * 14, y: a.y + (q.y - a.y) * k / 4 - 10 + (Math.random() - .5) * 14}); }
      jag.push({x: q.x, y: q.y - 10});
    });
    particle({x: 0, y: 0, points: jag, color, life, kind: 'bolt'});
  }
  function text(x, y, value, color = '#ffd76a', size = 14) { particle({x, y, vy: -38, life: .9, text: value, color, size, kind: 'text'}); }

  function trail(s, dt) {
    let acc = (emission.get(s) || 0) + dt;
    const interval = s.type === 2 ? .018 : .025;
    while (acc >= interval) {
      acc -= interval;
      const jitter = () => (Math.random() - .5) * 12;
      if (s.type === 2) {
        particle({x: s.x + jitter(), y: s.y + jitter(), vx: jitter(), vy: -15 - Math.random() * 25, gravity: -12, life: .35 + Math.random() * .3, size: 2 + Math.random() * 3, color: Math.random() > .5 ? '#ffcb70' : '#ef8045', kind: 'ember'});
        particle({x: s.x, y: s.y, vx: jitter(), vy: -18, life: .55, size: 4, color: '#777668', kind: 'smoke'});
      } else particle({x: s.x + jitter() * .4, y: s.y + jitter() * .4, vx: jitter(), vy: jitter(), life: s.type === 0 ? .23 : .4, size: s.type === 0 ? 1.7 : 2.6, color: s.type === 0 ? '#ffe0a0' : towerTypes[s.type].color, kind: s.type === 3 ? 'frost' : 'spark'});
    }
    emission.set(s, acc);
  }

  function impact(s) {
    if (s.type === 2) {
      ring(s.tx, s.ty, '#ffc27b', 58);
      for (let i = 0; i < 28; i++) particle({x: s.tx, y: s.ty, vx: (Math.random() - .5) * 190, vy: -Math.random() * 110, gravity: 100, life: .3 + Math.random() * .5, size: 2 + Math.random() * 3, color: i % 2 ? '#ffb953' : '#ee7445', kind: 'ember'});
    } else {
      burst(s.tx, s.ty, towerTypes[s.type].color, 7);
      if (s.type !== 0) ring(s.tx, s.ty, towerTypes[s.type].color, s.type === 3 ? 30 : 20);
    }
  }

  function update(dt, shots = []) {
    for (const s of shots) trail(s, dt);
    for (const p of particles) { p.vy += p.gravity * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    particles = particles.filter(p => p.life > 0);
  }

  function draw(ctx) {
    for (const p of particles) {
      const fade = Math.max(0, p.life / p.maxLife);
      ctx.save(); ctx.globalAlpha = fade * (p.kind === 'smoke' ? .22 : 1);
      if (p.kind === 'bolt') {
        ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = p.color; ctx.lineCap = 'round';
        for (const [w, a] of [[7, .25], [2.4, 1]]) {
          ctx.globalAlpha = fade * a; ctx.lineWidth = w; ctx.beginPath();
          p.points.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.stroke();
        }
      } else if (p.kind === 'text') {
        ctx.fillStyle = p.color; ctx.font = `800 ${p.size}px sans-serif`; ctx.textAlign = 'center';
        ctx.strokeStyle = '#1a1208'; ctx.lineWidth = 3; ctx.strokeText(p.text, p.x, p.y); ctx.fillText(p.text, p.x, p.y);
      } else if (p.kind === 'ring') { ctx.strokeStyle = p.color; ctx.lineWidth = 2 * fade; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - fade), 0, Math.PI * 2); ctx.stroke(); }
      else if (p.kind === 'smoke') ellipse(ctx, p.x, p.y, p.size * (2 - fade), p.size * (2 - fade), p.color);
      else {
        ctx.globalCompositeOperation = 'lighter';
        const size = p.size * (.4 + fade * .6);
        ellipse(ctx, p.x, p.y, size, size, p.color);
        if (p.kind === 'ember') ellipse(ctx, p.x, p.y, size * 2.1, size * 2.1, p.color + '24');
        if (p.kind === 'frost') { ctx.strokeStyle = p.color; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x - 4, p.y); ctx.lineTo(p.x + 4, p.y); ctx.moveTo(p.x, p.y - 4); ctx.lineTo(p.x, p.y + 4); ctx.stroke(); }
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // Wire simulation events to visuals.
  function attach(game) {
    const at = t => game.sites[t.site];
    game.on('built', ({tower}) => { const c = towerTypes[tower.type].color; burst(...at(tower), c, 15); ring(...at(tower), c, 35); });
    game.on('upgraded', ({tower}) => { const c = towerTypes[tower.type].color; burst(...at(tower), c, 24); ring(...at(tower), c, 48); });
    game.on('sold', ({tower}) => burst(...at(tower), '#d5c596', 18));
    game.on('impact', ({shot, hit}) => { impact(shot); if (hit) burst(shot.tx, shot.ty, towerTypes[shot.type].color, 4); });
    game.on('killed', ({enemy}) => burst(enemy.x, enemy.y, '#d3d596', 8));
    game.on('impact', ({shot}) => { if (shot.crit) text(shot.tx, shot.ty - 22, 'CRIT ' + Math.round(shot.damage), '#ffd76a', 13); });
    game.on('chain', ({points, tower}) => { const [x, y] = at(tower); bolt([{x, y: y - 45}, ...points]); for (const q of points) burst(q.x, q.y, '#d9c6ff', 3); });
    game.on('pulse', ({tower}) => { const [x, y] = at(tower), r = game.towerRange(tower); ring(x, y, '#bff3ff', r); ring(x, y, '#ffffff', r * .7);
      for (let i = 0; i < 26; i++) { const a = Math.random() * Math.PI * 2, d = Math.random() * r; particle({x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vy: -10, life: .7, size: 2.4, color: '#c8f4ff', kind: 'frost'}); } });
    game.on('heal', ({enemy, targets}) => { if (!targets.length) return; ring(enemy.x, enemy.y, '#8fe07a', 60);
      for (const o of targets) for (let i = 0; i < 3; i++) particle({x: o.x + (Math.random() - .5) * 14, y: o.y - 8, vy: -30, life: .7, size: 2, color: '#9cf08a', kind: 'spark'}); });
    game.on('shieldBroken', ({enemy}) => { burst(enemy.x, enemy.y - 6, '#cfd8e0', 14); text(enemy.x, enemy.y - 26, 'SHIELD BROKEN', '#e0e8f0', 10); });
    game.on('enraged', ({enemy}) => { ring(enemy.x, enemy.y, '#ff5a3a', 70); burst(enemy.x, enemy.y, '#ff7a4a', 30); text(enemy.x, enemy.y - 44, 'ENRAGED!', '#ff7050', 16); });
    game.on('meteorImpact', ({meteor: m}) => { ring(m.x, m.y, '#ffb35a', 60); ring(m.x, m.y, '#fff0b0', 35);
      for (let i = 0; i < 34; i++) particle({x: m.x, y: m.y, vx: (Math.random() - .5) * 240, vy: -Math.random() * 160, gravity: 160, life: .4 + Math.random() * .6, size: 2 + Math.random() * 3.5, color: i % 3 ? '#ffb953' : '#ff6a3a', kind: 'ember'});
      for (let i = 0; i < 8; i++) particle({x: m.x + (Math.random() - .5) * 30, y: m.y, vx: (Math.random() - .5) * 30, vy: -20, life: 1.2, size: 7, color: '#5a5048', kind: 'smoke'}); });
    game.on('soldierHit', ({enemy}) => burst(enemy.x, enemy.y - 4, '#f2f0d8', 3));
    game.on('soldierDied', ({soldier}) => burst(soldier.x, soldier.y, '#c9b48a', 10));
    game.on('soldierSpawned', ({soldier}) => ring(soldier.x, soldier.y, '#e6c27a', 18));
    game.on('enemyAttack', ({enemy, splash}) => { if (splash) { ring(enemy.blocker?.x ?? enemy.x, enemy.blocker?.y ?? enemy.y, '#ffb050', 34); burst(enemy.x, enemy.y, '#ffb050', 10); } });
    game.on('rally', ({tower}) => ring(tower.rally.x, tower.rally.y, '#e6c27a', 26));
    game.on('specialized', ({tower}) => { const [x, y] = at(tower); ring(x, y, '#ffe08a', 70); burst(x, y - 30, '#ffe08a', 40); text(x, y - 80, '★ ' + game.specOf(tower).name, '#ffe08a', 13); });
    game.on('spellCast', ({id, x, y}) => { if (id === 'militia') { ring(x, y, '#e6c27a', 40); burst(x, y, '#f0d890', 16); } });
    game.on('reset', () => { particles = []; });
  }

  return {particle, burst, ring, bolt, text, trail, impact, update, draw, attach, get particles() { return particles; }, clear() { particles = []; }};
}
