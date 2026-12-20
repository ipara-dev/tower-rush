// Paints a level's landscape once onto an offscreen canvas. Combat is drawn over it each frame.
// The random sequence (seeded LCG) is kept identical to v1 so Whispering Pass looks the same.
import {ellipse, poly} from './shapes.js';

// options.scenery = false paints only the ground (for the 3D view, which builds trees, rocks,
// castle and sign as models). Returns the scenery positions either way.
export function paintTerrain(g, level, path, {scenery = true, vignette: useVignette = true} = {}) {
  const {w: W, h: H} = level.size, T = level.terrain, sites = level.sites;
  let seed = T.seed;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const distancePath = path.distanceTo;
  const stroke = (pts, layers) => {
    for (const [width, color] of layers) {
      g.strokeStyle = color; g.lineWidth = width; g.beginPath();
      pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke();
    }
  };

  function tree(x, y, size) {
    ellipse(g, x + 8, y + 8, size * .65, size * .25, '#1b342b65');
    g.fillStyle = '#584b33'; g.fillRect(x - 4, y - size * .7, 8, size * .8);
    for (let i = 0; i < 3; i++) {
      const top = y - size * 1.9 + i * size * .43;
      poly(g, [[x, top], [x - size * (.55 + i * .08), top + size * .9], [x + size * (.53 + i * .08), top + size * .9]], ['#203e32', '#284c38', '#34573b'][i]);
      poly(g, [[x, top], [x, top + size * .9], [x - size * (.55 + i * .08), top + size * .9]], ['#2b4935', '#34533b', '#426341'][i]);
    }
  }

  // Ground
  g.fillStyle = '#4c6540'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 800; i++) { const x = rand() * W, y = rand() * H; ellipse(g, x, y, 10 + rand() * 70, 7 + rand() * 35, ['#57704730', '#6c80432a', '#324f3635'][i % 3]); }

  // Water
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (T.water) stroke(T.water, [[65, '#324f3f'], [47, '#5b7870'], [36, '#668d86']]);
  if (T.ripples) {
    const r = T.ripples;
    for (let i = 0; i < r.count; i++) {
      const x = r.x + rand() * r.w, y = r.y + (x - r.x) * r.slope + rand() * r.jitter;
      g.strokeStyle = '#9eb5a05a'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 10, y); g.stroke();
    }
  }

  // Road and grass tufts
  stroke(level.path, [[70, '#354830'], [62, '#a99869'], [49, '#c3ad7b'], [35, '#c7b384']]);
  for (let i = 0; i < 700; i++) {
    const x = rand() * W, y = rand() * H;
    if (distancePath(x, y) < 23) ellipse(g, x, y, 1 + rand() * 2, .7, '#96815650');
    else if (distancePath(x, y) > 42) {
      g.strokeStyle = '#83915a60'; g.lineWidth = 1; g.beginPath();
      g.moveTo(x, y); g.lineTo(x - 2, y - 5); g.moveTo(x, y); g.lineTo(x + 3, y - 4); g.stroke();
    }
  }

  // Timber bridge
  if (T.bridge) {
    g.save(); g.translate(T.bridge.x, T.bridge.y); g.rotate(T.bridge.angle);
    g.fillStyle = '#453f2c'; g.fillRect(-35, -27, 70, 54);
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#a38b57' : '#91794c'; g.fillRect(-34 + i * 9, -25, 7, 50); }
    g.fillStyle = '#584a31'; g.fillRect(-39, -29, 78, 5); g.fillRect(-39, 24, 78, 5);
    g.restore();
  }

  // Forest, kept clear of the road, build sites and excluded zones
  const blocked = (x, y) => (T.noTrees ?? []).some(([x0, y0, x1, y1]) => x > x0 && x < x1 && y > y0 && y < y1);
  const forest = [];
  for (let i = 0; i < 210; i++) {
    const x = rand() * W, y = rand() * H;
    if (distancePath(x, y) > 85 && sites.every(s => Math.hypot(s[0] - x, s[1] - y) > 66) && !blocked(x, y)) forest.push([x, y, 18 + rand() * 17]);
  }
  forest.sort((a, b) => a[1] - b[1]);
  if (scenery) forest.forEach(t => tree(...t));

  // Rocks
  const rocks = [];
  for (let i = 0; i < 34; i++) {
    const x = rand() * W, y = rand() * H;
    if (distancePath(x, y) > 45 && sites.every(s => Math.hypot(s[0] - x, s[1] - y) > 50)) {
      rocks.push([x, y]);
      if (!scenery) continue;
      ellipse(g, x + 3, y + 5, 12, 5, '#263e2f66');
      poly(g, [[x - 10, y + 3], [x - 7, y - 7], [x + 3, y - 11], [x + 10, y - 2], [x + 8, y + 5]], '#7a836c');
      poly(g, [[x - 7, y - 7], [x + 3, y - 11], [x + 10, y - 2], [x, y - 1]], '#979e80');
    }
  }

  if (scenery) {
    if (T.castle) drawCastle(g, T.castle.x, T.castle.y);
    if (T.sign) drawSign(g, T.sign.x, T.sign.y);
    for (const [x, y] of T.mushrooms ?? []) { g.fillStyle = '#c6b993'; g.fillRect(x, y, 3, 9); ellipse(g, x + 1, y, 7, 4, '#b27454'); }
  }
  if (!useVignette) return {forest, rocks};

  const vignette = g.createRadialGradient(W / 2, H * 35 / 72, 200, W / 2, H * 35 / 72, 650);
  vignette.addColorStop(0, '#11291b00'); vignette.addColorStop(1, '#102b244f');
  g.fillStyle = vignette; g.fillRect(0, 0, W, H);
  return {forest, rocks};
}

// Castle at the end of the trail; (cx, cy) is the centre of its ground shadow.
function drawCastle(g, cx, cy) {
  g.save(); g.translate(cx - 1052, cy - 381);
  ellipse(g, 1052, 381, 58, 17, '#26362f70');
  g.fillStyle = '#a9ac91'; g.fillRect(1014, 305, 76, 69);
  g.fillStyle = '#737e70'; g.fillRect(1070, 305, 20, 69);
  for (const x of [1005, 1075]) {
    g.fillStyle = '#bdbea2'; g.fillRect(x, 282, 25, 89);
    g.fillStyle = '#7d8978'; g.fillRect(x + 18, 282, 7, 89);
    poly(g, [[x - 6, 283], [x + 12, 250], [x + 31, 283]], '#385850');
    g.fillStyle = '#263f38'; g.fillRect(x + 8, 303, 7, 15);
  }
  g.fillStyle = '#263b32'; g.beginPath(); g.roundRect(1038, 338, 23, 39, [12, 12, 0, 0]); g.fill();
  g.fillStyle = '#d4df9d'; g.fillRect(1050, 262, 2, 43);
  poly(g, [[1052, 262], [1076, 270], [1052, 279]], '#d2df8b');
  for (let i = 0; i < 5; i++) { g.fillStyle = '#c1c0a3'; g.fillRect(1018 + i * 13, 297, 8, 15); }
  g.fillStyle = '#c3b17e'; g.fillRect(1033, 375, 35, 5);
  g.restore();
}

// Wooden entry sign; (x, y) is the top of its post.
function drawSign(g, x, y) {
  g.save(); g.translate(x - 44, y - 243);
  g.fillStyle = '#6d5335'; g.fillRect(44, 243, 5, 32);
  poly(g, [[27, 235], [66, 235], [73, 245], [27, 251]], '#ae8d54');
  g.fillStyle = '#503d2a'; g.font = 'bold 12px sans-serif'; g.fillText('→', 40, 247);
  g.restore();
}
