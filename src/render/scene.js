// Draws one frame: terrain, range previews, build plots, towers, enemies, shots, particles.
import {ellipse, poly} from './shapes.js';
import {paintTerrain} from './terrain.js';
import {createEffects} from './effects.js';
import {canvasPoint, siteAt} from '../ui/hit-test.js';

// The classic 2D canvas view. The 3D view (render3d/) implements the same interface:
// draw(view, realDt), update(dt), pick(event, rect) -> {point, site}, dispose().
export function createRenderer2D({canvas, createCanvas, game, pixelRatio = 1}) {
  const {w: W, h: H} = game.level.size, sites = game.sites, types = game.towerTypes;
  const ctx = canvas.getContext('2d');
  canvas.width = W * pixelRatio; canvas.height = H * pixelRatio;
  const effects = createEffects(types);
  effects.attach(game);
  let terrain = null;

  function paint() {
    terrain = createCanvas();
    terrain.width = W * pixelRatio; terrain.height = H * pixelRatio;
    const g = terrain.getContext('2d');
    g.setTransform?.(pixelRatio, 0, 0, pixelRatio, 0, 0);
    paintTerrain(g, game.level, game.path);
  }
  paint();

  function drawTower(t) {
    const [x, y] = sites[t.site], c = types[t.type].color;
    ellipse(ctx, x + 4, y + 8, 29, 12, '#243b2b70'); ellipse(ctx, x, y, 25, 13, '#7a8264');
    ctx.fillStyle = '#b8b498'; ctx.fillRect(x - 17, y - 35, 34, 35);
    ctx.fillStyle = '#888e77'; ctx.fillRect(x + 7, y - 35, 10, 35);
    for (let i = 0; i < 3; i++) { ctx.strokeStyle = '#757d6555'; ctx.beginPath(); ctx.moveTo(x - 16, y - 8 - i * 10); ctx.lineTo(x + 16, y - 8 - i * 10); ctx.stroke(); }
    if (t.type === 0) {
      ctx.fillStyle = '#715939'; ctx.fillRect(x - 21, y - 46, 42, 17);
      for (let i = 0; i < 4; i++) ctx.fillRect(x - 23 + i * 13, y - 53, 7, 12);
      ctx.strokeStyle = c; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y - 42, 13, .2, 2.9); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y - 55); ctx.lineTo(x, y - 28); ctx.stroke();
    }
    if (t.type === 1) {
      poly(ctx, [[x - 23, y - 34], [x, y - 67], [x + 23, y - 34]], '#65577c');
      ellipse(ctx, x, y - 58, 11, 11, '#b99de72a');
      poly(ctx, [[x, y - 78], [x - 7, y - 64], [x, y - 55], [x + 7, y - 64]], c);
    }
    if (t.type === 2) {
      ellipse(ctx, x, y - 32, 22, 13, '#886d4b');
      ctx.save(); ctx.translate(x, y - 34); ctx.rotate((t.aim ?? -.8) + Math.PI / 2);
      ctx.fillStyle = '#353e36'; ctx.fillRect(-9, -27, 18, 29); ellipse(ctx, 0, -27, 9, 4, '#1e2823');
      ctx.strokeStyle = '#a5a488'; ctx.lineWidth = 3; ctx.strokeRect(-9, -24, 18, 17); ctx.restore();
    }
    if (t.type === 3) {
      poly(ctx, [[x - 17, y - 30], [x, y - 79], [x + 15, y - 30]], '#76adb8');
      poly(ctx, [[x, y - 79], [x, y - 28], [x + 15, y - 30]], '#aedee1');
      ellipse(ctx, x, y - 45, 25, 22, '#aadfe313');
    }
    if (t.type === 4) {
      ctx.fillStyle = '#8a6a44'; ctx.fillRect(x - 21, y - 30, 42, 8);
      poly(ctx, [[x - 24, y - 30], [x, y - 52], [x + 24, y - 30]], '#9b4a36');
      poly(ctx, [[x, y - 52], [x + 24, y - 30], [x + 8, y - 30]], '#7a3a2b');
      ctx.fillStyle = '#3b2a1c'; ctx.beginPath(); ctx.roundRect(x - 6, y - 18, 12, 18, [6, 6, 0, 0]); ctx.fill();
      ctx.strokeStyle = '#5b4a35'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 14, y - 46); ctx.lineTo(x + 14, y - 70); ctx.stroke();
      poly(ctx, [[x + 14, y - 70], [x + 30 + Math.sin(game.time * 5) * 2, y - 65], [x + 14, y - 59]], c);
    }
    const sp = game.specOf(t);
    if (sp) {
      // A gilded crown ring and a spec-specific ornament mark specialized towers.
      ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y - 2, 27, 14, 0, 0, Math.PI * 2); ctx.stroke();
      const glyph = {longbow: '➶', volley: '⋔', storm: 'ϟ', hex: '☉', mortar: '▲', fire: '♨', glacier: '❅', rime: '✧', shieldwall: '⛨', rangers: '➹'}[sp.id];
      ctx.fillStyle = '#1d2a22e0'; ctx.beginPath(); ctx.arc(x - 22, y - 40, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe08a'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(glyph ?? '★', x - 22, y - 36);
      if (sp.id === 'storm' || sp.id === 'glacier' || sp.id === 'fire') {
        const glow = sp.id === 'storm' ? '#d9c6ff' : sp.id === 'glacier' ? '#bff3ff' : '#ff9a4a';
        ellipse(ctx, x, y - 60, 14 + Math.sin(game.time * 4) * 3, 14 + Math.sin(game.time * 4) * 3, glow + '30');
      }
    }
    ctx.fillStyle = '#233526'; ctx.beginPath(); ctx.roundRect(x - 13, y + 5, 26, 13, 5); ctx.fill();
    ctx.fillStyle = sp ? '#ffe08a' : c; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(sp ? '★★★★' : '★'.repeat(t.level), x, y + 15);
  }

  function drawSoldier(s) {
    if (s.dead) return;
    const bob = s.moving ? Math.sin(game.time * 14 + s.id) * 1.5 : 0, x = s.x, y = s.y + bob;
    const body = s.kind === 'militia' ? '#b08a5a' : s.kind === 'ranger' ? '#5f8a4a' : '#7d8fa0';
    ellipse(ctx, x + 1, s.y + 5, 7, 3, '#20302466');
    ctx.fillStyle = body; ctx.beginPath(); ctx.roundRect(x - 5, y - 11, 10, 13, 3); ctx.fill();
    ellipse(ctx, x, y - 14, 4.2, 4.2, '#e8c9a0');
    ctx.fillStyle = s.kind === 'ranger' ? '#3f5f30' : '#9aa7b2'; ctx.beginPath(); ctx.arc(x, y - 15, 4.6, Math.PI, 0); ctx.fill();
    if (s.kind === 'ranger') { ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x + 6, y - 7, 6, -1.3, 1.3); ctx.stroke(); }
    else {
      const swing = s.target ? Math.sin(game.time * 12 + s.id) * .8 : 0;
      ctx.save(); ctx.translate(x + 5, y - 7); ctx.rotate(-.6 + swing); ctx.fillStyle = '#e0e4e8'; ctx.fillRect(-1, -11, 2, 11); ctx.restore();
      ellipse(ctx, x - 6, y - 6, 3.4, 5, s.kind === 'militia' ? '#7a5a3a' : '#c9a24a');
    }
    if (s.hp < s.max) { ctx.fillStyle = '#26362b'; ctx.fillRect(x - 7, y - 24, 14, 2.5); ctx.fillStyle = '#9fd07a'; ctx.fillRect(x - 7, y - 24, 14 * Math.max(0, s.hp / s.max), 2.5); }
  }

  function drawFlag(t, selected) {
    const {x, y} = t.rally;
    ctx.save(); ctx.globalAlpha = selected ? 1 : .55;
    ctx.strokeStyle = '#5b4a35'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 18); ctx.stroke();
    poly(ctx, [[x, y - 18], [x + 10, y - 15], [x, y - 11]], '#e6c27a');
    if (selected) { ctx.strokeStyle = '#e6c27a88'; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.ellipse(x, y, 26, 13, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
    ctx.restore();
  }

  function drawZone(z) {
    const f = Math.min(1, z.time / .4), flick = Math.sin(game.time * 20 + z.id) * 2;
    ctx.save(); ctx.globalAlpha = .75 * f;
    const g = ctx.createRadialGradient(z.x, z.y, 2, z.x, z.y, z.radius);
    g.addColorStop(0, '#ffcf6aaa'); g.addColorStop(.5, '#ff6a2a66'); g.addColorStop(1, '#ff4a1a00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(z.x, z.y, z.radius + flick, (z.radius + flick) * .55, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (Math.random() < .5) effects.particle({x: z.x + (Math.random() - .5) * z.radius * 1.4, y: z.y + (Math.random() - .5) * z.radius * .7, vy: -40, gravity: -20, life: .5, size: 2.5, color: Math.random() > .5 ? '#ffb040' : '#ff6a30', kind: 'ember'});
  }

  function drawMeteor(m) {
    const k = 1 - m.t / m.total, h = (1 - k) * 260;
    ctx.save();
    ctx.strokeStyle = '#ff9a4a'; ctx.globalAlpha = .4 + k * .5; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.ellipse(m.x, m.y, 30 * (1.4 - k * .4), 15 * (1.4 - k * .4), 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ellipse(ctx, m.x, m.y, 12 * k + 4, 6 * k + 2, '#1a1008aa');
    const mx = m.x - h * .45, my = m.y - h;
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(mx, my, 1, mx, my, 22); g.addColorStop(0, '#fff2c0'); g.addColorStop(.35, '#ff9a3a'); g.addColorStop(1, '#ff4a1a00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(mx, my, 22, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffb05a88'; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx - 40, my - 90); ctx.stroke();
    ctx.restore();
  }

  function drawTargeting(tg) {
    if (!tg || tg.x === undefined) return;
    const color = tg.valid ? (tg.kind === 'spell' && tg.id === 'meteor' ? '#ffb35a' : '#e6c27a') : '#e06a5a';
    if (tg.kind === 'rally') {
      const t = game.towers.find(x => x.id === tg.towerId);
      if (t) { const [sx, sy] = sites[t.site], r = game.towerRange(t); ctx.save(); ctx.strokeStyle = '#e6c27a99'; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
    }
    ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color + '22'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(tg.x, tg.y, tg.radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.setLineDash([4, 6]); ctx.beginPath(); ctx.arc(tg.x, tg.y, tg.radius + 6 + Math.sin(game.time * 6) * 2, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }

  function drawEnemy(e, time) {
    const spec = game.enemyTypes[e.kind], r = spec.radius, still = e.frozen > 0;
    const bob = still ? 0 : Math.sin(time * 10 + e.phase) * 2, lift = e.flying ? 30 + Math.sin(time * 3 + e.phase) * 4 : 0, y = e.y - lift;
    ellipse(ctx, e.x + 2, e.y + 6, r * (e.flying ? .8 : 1), e.flying ? 3 : 5, e.flying ? '#20302440' : '#20302466');
    if (e.enraged) ellipse(ctx, e.x, y - r * .4, r * 1.6, r * 1.5, '#ff4a2a' + (Math.sin(time * 10) > 0 ? '38' : '24'));
    if (e.flying) {
      const flap = Math.sin(time * 18 + e.phase) * 9;
      poly(ctx, [[e.x - 2, y - 4], [e.x - r * 2.2, y - 8 - flap], [e.x - r * 1.3, y + 1]], spec.body);
      poly(ctx, [[e.x + 2, y - 4], [e.x + r * 2.2, y - 8 - flap], [e.x + r * 1.3, y + 1]], spec.body);
      ellipse(ctx, e.x, y - 4, r * .7, r * .8, spec.head);
      ctx.fillStyle = '#ffde6a'; ctx.fillRect(e.x - 3, y - 7, 2, 2); ctx.fillRect(e.x + 1, y - 7, 2, 2);
    } else if (e.kind === 'spider' || e.kind === 'brood') {
      ctx.strokeStyle = spec.head; ctx.lineWidth = e.kind === 'brood' ? 2.4 : 1.4;
      for (let i = 0; i < 4; i++) for (const side of [-1, 1]) {
        const k = Math.sin(time * 16 + i + e.phase) * 2;
        ctx.beginPath(); ctx.moveTo(e.x, y - r * .3); ctx.lineTo(e.x + side * r * 1.2, y - r * .7 + i * r * .35 + k); ctx.lineTo(e.x + side * r * 1.5, y + r * .2 + i * 2); ctx.stroke();
      }
      ellipse(ctx, e.x, y - r * .3, r, r * .8, spec.body);
      ellipse(ctx, e.x, y - r * 1.05, r * .5, r * .45, spec.head);
      if (e.kind === 'brood') for (let i = 0; i < 4; i++) ellipse(ctx, e.x - r * .5 + i * r * .33, y - r * .1, 2, 2, '#c8b080');
      ctx.fillStyle = '#ff5040'; ctx.fillRect(e.x - 2, y - r * 1.1, 1.5, 1.5); ctx.fillRect(e.x + 1, y - r * 1.1, 1.5, 1.5);
    } else {
      ctx.fillStyle = spec.body; ctx.beginPath(); ctx.roundRect(e.x - r * .75, y - r + bob, r * 1.5, r * 1.4, 4); ctx.fill();
      ellipse(ctx, e.x, y - r + bob, r * .65, r * .63, spec.head);
      poly(ctx, [[e.x - r, y - r - 4 + bob], [e.x - r * .5, y - r - 5 + bob], [e.x - r * .6, y - r + 2 + bob]], '#a4b376');
      ctx.fillStyle = e.enraged ? '#ff3a2a' : '#233123'; ctx.fillRect(e.x - 4, y - r - 1 + bob, 2, 2); ctx.fillRect(e.x + 3, y - r - 1 + bob, 2, 2);
      const walk = e.blocked || still ? 0 : Math.sin(time * 12 + e.phase) * 3;
      ctx.strokeStyle = '#473e30'; ctx.lineWidth = 3; ctx.beginPath();
      ctx.moveTo(e.x - 4, y + 3); ctx.lineTo(e.x - 5 + walk, y + 9);
      ctx.moveTo(e.x + 4, y + 3); ctx.lineTo(e.x + 5 - walk, y + 9); ctx.stroke();
      if (spec.shield) { ctx.fillStyle = '#566466'; ctx.fillRect(e.x - r - 2, y - r, r * .7, r + 4); }
      if (e.kind === 'shaman') { ctx.strokeStyle = '#7a5a3a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(e.x + r, y + 6); ctx.lineTo(e.x + r, y - r * 2); ctx.stroke(); ellipse(ctx, e.x + r, y - r * 2, 3.5, 3.5, '#9cf08a'); }
      if (e.kind === 'sapper') { ellipse(ctx, e.x + r * .9, y - 2, 4.5, 4.5, '#2a2a2a'); ctx.fillStyle = '#ffb040'; ctx.fillRect(e.x + r * .9, y - 9, 1.5, 4); }
      if (e.kind === 'shield' && e.shield > 0) {
        ctx.fillStyle = '#b8c4cc'; ctx.beginPath(); ctx.roundRect(e.x - r - 5, y - r - 2, r * .9, r * 1.6, [2, 2, 6, 6]); ctx.fill();
        ctx.strokeStyle = '#6a7a84'; ctx.lineWidth = 1.5; ctx.stroke();
      }
      if (e.kind === 'boss') poly(ctx, [[e.x - 8, y - r * 1.55 + bob], [e.x - 4, y - r * 2 + bob], [e.x, y - r * 1.6 + bob], [e.x + 4, y - r * 2 + bob], [e.x + 8, y - r * 1.55 + bob]], '#d9b24a');
    }
    if (still) { ctx.save(); ctx.globalAlpha = .55; ctx.fillStyle = '#c8f2ff'; ctx.beginPath(); ctx.roundRect(e.x - r - 2, y - r * 2 - 2, r * 2 + 4, r * 2 + 10, 4); ctx.fill(); ctx.restore(); }
    else if (e.slowAmt > 0) { ctx.strokeStyle = '#a6e2ed'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(e.x, e.y + 5, r + 4, 6, 0, 0, Math.PI * 2); ctx.stroke(); }
    if (e.hexTime > 0) { ctx.fillStyle = '#c69cff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('☉', e.x, y - r * 2 - 12); }
    if (e.shredTime > 0) { ctx.fillStyle = '#a6e2ed'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('⟋⟋', e.x + r + 6, y - r); }
    const barY = y - r * 2 - 8;
    ctx.fillStyle = '#26362b'; ctx.fillRect(e.x - r, barY, r * 2, 4);
    ctx.fillStyle = e.hp / e.max > .4 ? '#c2db7d' : '#df9277'; ctx.fillRect(e.x - r, barY, r * 2 * Math.max(0, e.hp / e.max), 4);
    if (e.shieldMax > 0 && e.shield > 0) { ctx.fillStyle = '#d8e4ec'; ctx.fillRect(e.x - r, barY - 3, r * 2 * e.shield / e.shieldMax, 2); }
  }

  function drawRange(site, {selected, choice, upgradePreview}) {
    const t = game.towerAt(site), spec = types[t ? t.type : choice], r = t ? game.towerRange(t) : spec.range, [x, y] = sites[site];
    const step = game.rules.rangePerLevel, preview = t && site === selected && upgradePreview && t.level < game.rules.maxLevel;
    ctx.save(); ctx.fillStyle = spec.color + '1c'; ctx.strokeStyle = spec.color + '99'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = spec.color + '55'; ctx.lineWidth = 1; ctx.setLineDash([3, 7]); ctx.beginPath(); ctx.arc(x, y, r - 5, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    const minR = t ? game.specOf(t)?.minRange : 0;
    if (minR) { ctx.strokeStyle = '#e06a5a99'; ctx.setLineDash([4, 5]); ctx.beginPath(); ctx.arc(x, y, minR, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
    if (preview) { ctx.strokeStyle = '#f1e5af'; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.arc(x, y, r + step, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
    ctx.fillStyle = '#17281de8'; ctx.beginPath(); ctx.roundRect(x - 57, y + r - 10, 114, 21, 5); ctx.fill();
    ctx.fillStyle = spec.color; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText((t ? 'RANGE ' : 'BUILD RANGE ') + r + (preview ? ' → ' + (r + step) : ''), x, y + r + 4);
    ctx.restore();
  }

  function drawPlot(i, hovered) {
    const [x, y] = sites[i], on = i === hovered;
    ellipse(ctx, x, y + 6, 28, 14, '#283d2c75'); ellipse(ctx, x, y, 27, 18, on ? '#a8b785' : '#92967b'); ellipse(ctx, x, y, 21, 13, '#657551');
    ctx.strokeStyle = on ? '#e0efaa' : '#b5bc93'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 5]);
    ctx.beginPath(); ctx.ellipse(x, y, 23, 15, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = on ? '#edf3be' : '#c4ce9c'; ctx.font = '24px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('+', x, y + 7);
  }

  // view: {selected, hovered, choice, upgradePreview, paused, time}
  function draw(view) {
    ctx.setTransform?.(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(terrain, 0, 0, W, H);
    // Keep the selected tower visible while independently previewing a hovered plot.
    const focused = new Set();
    if (view.selected !== null) focused.add(view.selected);
    if (view.hovered >= 0) focused.add(view.hovered);
    for (const site of focused) drawRange(site, view);
    for (let i = 0; i < sites.length; i++) if (!game.towerAt(i)) drawPlot(i, view.hovered);
    for (const z of game.zones) drawZone(z);
    for (const t of game.towers) if (t.rally) drawFlag(t, view.selected === t.site);

    const objects = [...game.towers.map(t => ({y: sites[t.site][1], t})), ...game.enemies.filter(e => !e.flying).map(e => ({y: e.y, e})),
      ...game.soldiers.map(s => ({y: s.y, s}))].sort((a, b) => a.y - b.y);
    for (const o of objects) o.t ? drawTower(o.t) : o.e ? drawEnemy(o.e, view.time) : drawSoldier(o.s);
    for (const e of game.enemies) if (e.flying) drawEnemy(e, view.time);
    for (const m of game.meteors) drawMeteor(m);

    for (const s of game.shots) {
      ctx.strokeStyle = s.spec === 'fire' ? '#ff8a3a' : s.spec === 'hex' ? '#b070ff' : types[s.type].color; ctx.lineWidth = s.type === 0 ? 2 : s.spec === 'rime' ? 4 : 3;
      ctx.beginPath(); ctx.moveTo(s.x, s.y);
      const a = Math.atan2(s.ty - s.y, s.tx - s.x);
      ctx.lineTo(s.x - Math.cos(a) * 10, s.y - Math.sin(a) * 10); ctx.stroke();
      ellipse(ctx, s.x, s.y, s.type === 2 ? 5 : 3, s.type === 2 ? 5 : 3, s.type === 2 ? '#3b4033' : types[s.type].color);
    }
    effects.draw(ctx);
    drawTargeting(view.targeting);

    if (view.paused && !game.ended) {
      ctx.fillStyle = '#14251b88'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#eff1d6'; ctx.font = '600 38px Georgia'; ctx.textAlign = 'center'; ctx.fillText('Battle paused', W / 2, H / 2);
      ctx.font = '14px sans-serif'; ctx.fillText('Take a breath. Plan your next move.', W / 2, H / 2 + 30);
    }
  }

  return {
    kind: '2d', draw, paint, effects,
    update: dt => effects.update(dt, game.shots),
    pick(e, rect) { const point = canvasPoint(e, rect, W, H); return {point, site: siteAt(game, point)}; },
    dispose() {},
  };
}
export const createRenderer = createRenderer2D;
