// The 3D view (Three.js). Same interface as the 2D renderer:
//   draw(view, realDt), update(dt), pick(event, rect) -> {point, site}, dispose().
// It only reads simulation state and listens to simulation events; gameplay is unchanged.
import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {buildWorld} from './world.js';
import {buildTowerModel, animateTower} from './towers.js';
import {buildEnemyModel, animateEnemy} from './enemies.js';
import {createEffects3D} from './effects3d.js';
import {buildSoldierModel, animateSoldier, buildRallyFlag, animateRallyFlag} from './units.js';
import {mesh, glow, merge, textTexture, ease, clamp01, lerpAngle} from './kit.js';

export function supportsWebGL(document) {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

export function createRenderer3D({canvas, createCanvas, game, pixelRatio = 1, document, window}) {
  const {w: W, h: H} = game.level.size, types = game.towerTypes;
  const renderer = new THREE.WebGLRenderer({canvas, antialias: false, powerPreference: 'high-performance'});
  renderer.setPixelRatio(pixelRatio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.3;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1a2a20');
  scene.fog = new THREE.Fog('#1f3226', 1500, 3200);
  const camera = new THREE.PerspectiveCamera(30, 1100 / 720, 10, 6000);

  // ---- Lighting: warm low sun, sky fill ----
  scene.add(new THREE.HemisphereLight('#eef4ff', '#4d6544', 2.1));
  const sun = new THREE.DirectionalLight('#fff0d4', 3.1);
  sun.position.set(-420, 760, 330); sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {left: -720, right: 720, top: 520, bottom: -520, near: 100, far: 2000});
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .6; sun.shadow.radius = 3;
  scene.add(sun, sun.target);

  const world = buildWorld({scene, game, createCanvas});
  const toWorld = world.toWorld;
  const fx = createEffects3D(scene);

  // ---- Post-processing: MSAA render target, bloom for emissive parts, tone mapping ----
  const target = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, samples: 4});
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), .55, .45, .86);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---- Floating pollen ----
  const moteCount = 160, motePos = new Float32Array(moteCount * 3), moteSeed = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) { motePos.set([(Math.random() - .5) * W, 10 + Math.random() * 70, (Math.random() - .5) * H], i * 3); moteSeed[i] = Math.random() * 100; }
  const moteGeo = new THREE.BufferGeometry(); moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({color: '#fff3c4', size: 2.2, transparent: true, opacity: .7, blending: THREE.AdditiveBlending, depthWrite: false}));
  scene.add(motes);

  // ---- Range indicators (selected tower + hovered plot) ----
  const dashGeo = merge(Array.from({length: 48}, (_, i) => ({geometry: new THREE.RingGeometry(.955, .968, 3, 1, i / 48 * Math.PI * 2, Math.PI / 48)})));
  function rangeIndicator() {
    const g = new THREE.Group();
    const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 72), new THREE.MeshBasicMaterial({transparent: true, opacity: .1, depthWrite: false}));
    const edge = new THREE.Mesh(new THREE.RingGeometry(.985, 1, 96), new THREE.MeshBasicMaterial({transparent: true, opacity: .75, depthWrite: false}));
    const dash = new THREE.Mesh(dashGeo, new THREE.MeshBasicMaterial({transparent: true, opacity: .5, depthWrite: false}));
    const preview = new THREE.Mesh(new THREE.RingGeometry(.99, 1, 96), new THREE.MeshBasicMaterial({color: '#f1e5af', transparent: true, opacity: .9, depthWrite: false}));
    for (const m of [fill, edge, dash, preview]) { m.rotation.x = -Math.PI / 2; m.renderOrder = 2; g.add(m); }
    const label = new THREE.Sprite(new THREE.SpriteMaterial({transparent: true, depthTest: false}));
    label.renderOrder = 11;
    scene.add(g, label);
    g.visible = label.visible = false;
    return {g, fill, edge, dash, preview, label, text: ''};
  }
  const ranges = [rangeIndicator(), rangeIndicator()];
  const aim = rangeIndicator(); aim.preview.visible = false; aim.label.visible = false;
  const selRing = mesh(new THREE.TorusGeometry(31, 1.4, 6, 40), glow('#ffffff', 1.5).clone(), {rx: Math.PI / 2, y: 2, cast: false});
  selRing.visible = false; scene.add(selRing);

  // ---- Towers ----
  const towerViews = new Map(); // tower.id -> view
  const proxyGeo = new THREE.CylinderGeometry(28, 28, 1, 10).translate(0, .5, 0), proxyMat = new THREE.MeshBasicMaterial({visible: false});
  function createTowerView(t) {
    const model = buildTowerModel(t.type, t.level, types[t.type].color, game.specOf(t)?.id);
    const pos = toWorld(...game.sites[t.site]);
    model.group.position.copy(pos);
    scene.add(model.group);
    const proxy = new THREE.Mesh(proxyGeo, proxyMat); proxy.position.copy(pos); proxy.scale.y = model.top + 20; proxy.userData.site = t.site;
    scene.add(proxy);
    return {model, proxy, level: t.level + ':' + t.spec, state: {seed: Math.random() * 10, yaw: Math.random() * 6}, anim: 'build', animT: 0, site: t.site, type: t.type};
  }
  const sinking = [];
  function removeTowerView(v) { scene.remove(v.proxy); sinking.push({group: v.model.group, t: 0}); }

  // ---- Enemies ----
  const enemyViews = new Map(), corpses = [];
  const barGeo = new THREE.PlaneGeometry(1, 1);
  function createEnemyView(e) {
    const model = buildEnemyModel(e.kind, game.enemyTypes[e.kind]);
    const p = toWorld(e.x, e.y); model.root.position.copy(p);
    scene.add(model.root);
    const bar = new THREE.Group();
    const back = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({color: '#1d2a20', depthTest: false, transparent: true, opacity: .85}));
    const fill = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({color: '#c2db7d', depthTest: false}));
    back.renderOrder = 8; fill.renderOrder = 9; fill.position.z = .1;
    const width = {boss: 56, brute: 32, brood: 32, shield: 28, spider: 14}[e.kind] ?? 22;
    back.scale.set(width + 2.4, 5, 1); fill.scale.set(width, 3.2, 1);
    let shieldFill = null;
    if (e.shieldMax > 0) { shieldFill = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({color: '#dfe8f0', depthTest: false})); shieldFill.renderOrder = 9; shieldFill.position.set(0, 4, .1); shieldFill.scale.set(width, 2, 1); bar.add(shieldFill); }
    bar.add(back, fill); scene.add(bar);
    return {model, bar, fill, shieldFill, width, x: p.x, z: p.z, yaw: 0, spawn: 0};
  }
  function disposeEnemyView(v) { scene.remove(v.model.root, v.bar); }

  // ---- Projectiles ----
  const shotViews = new Map();
  const arrowGeo = new THREE.CylinderGeometry(.5, .5, 14, 4).rotateX(Math.PI / 2), tipGeo = new THREE.ConeGeometry(1.2, 3.5, 4).rotateX(Math.PI / 2);
  const orbGeo = new THREE.IcosahedronGeometry(3.6, 1), ballGeo = new THREE.SphereGeometry(4.6, 10, 8), shardGeo = new THREE.OctahedronGeometry(3);
  function createShotView(s, tower, soldier = null) {
    let obj;
    if (s.type === 0) { obj = new THREE.Group(); obj.add(new THREE.Mesh(arrowGeo, new THREE.MeshStandardMaterial({color: '#8a6a40'}))); obj.add(mesh(tipGeo, glow('#ffe7b0', 1.2), {z: 8, cast: false})); }
    else if (s.type === 1) obj = new THREE.Mesh(orbGeo, glow(s.spec === 'hex' ? '#b070ff' : s.spec === 'storm' ? '#e6dcff' : types[1].color, 4));
    else if (s.type === 2) obj = new THREE.Mesh(ballGeo, new THREE.MeshStandardMaterial({color: '#2e3430', roughness: .5, metalness: .4}));
    else if (s.spec === 'fire') obj = new THREE.Mesh(ballGeo, glow('#ff7a2a', 3));
    else { obj = new THREE.Mesh(shardGeo, glow('#d8fbff', 3)); if (s.spec === 'rime') obj.scale.set(1, 1, 3); }
    obj.castShadow = s.type === 2;
    scene.add(obj);
    const tv = tower && towerViews.get(tower.id);
    let start = soldier ? toWorld(soldier.x, soldier.y).setY(22) : toWorld(...game.sites[tower?.site ?? 0]).setY(tv ? tv.model.top : 60);
    if (s.type === 2 && tv?.model.parts.muzzle) { tv.model.group.updateMatrixWorld(true); start = tv.model.parts.muzzle.getWorldPosition(new THREE.Vector3()); }
    const startDist = Math.max(1, Math.hypot(s.tx - s.x, s.ty - s.y));
    return {obj, start, startDist, prev: start.clone(), emit: 0, type: s.type};
  }

  // ---- Soldiers, rally flags, burning ground, meteors ----
  const soldierViews = new Map(), fallen = [], flags = new Map(), meteorViews = new Map();
  function createSoldierView(s) {
    const t = game.towers.find(x => x.id === s.towerId), heavy = t && game.specOf(t)?.id === 'shieldwall';
    const model = buildSoldierModel(s.kind, heavy);
    scene.add(model.root);
    const bar = new THREE.Group();
    const back = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({color: '#1d2a20', depthTest: false, transparent: true, opacity: .85}));
    const fill = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({color: '#8fd0ff', depthTest: false}));
    back.renderOrder = 8; fill.renderOrder = 9; fill.position.z = .1; back.scale.set(18, 4, 1); fill.scale.set(16, 2.6, 1);
    bar.add(back, fill); scene.add(bar);
    const p = toWorld(s.x, s.y);
    return {model, bar, fill, x: p.x, z: p.z, yaw: 0, heavy, spawn: 0};
  }
  const zoneGeo = new THREE.CircleGeometry(1, 40);
  const zoneViews = Array.from({length: 12}, () => {
    const m = new THREE.Mesh(zoneGeo, new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {uTime: {value: 0}, uFade: {value: 1}},
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime; uniform float uFade;
        void main(){ vec2 p = vUv - .5; float d = length(p) * 2.; float a = atan(p.y, p.x);
          float n = sin(a * 7. + uTime * 5.) * .5 + sin(a * 13. - uTime * 7. + d * 9.) * .5;
          float edge = smoothstep(1., .55 + n * .12, d);
          vec3 col = mix(vec3(1., .35, .08), vec3(1., .82, .35), smoothstep(.8, .1, d) * (.6 + .4 * sin(uTime * 9. + d * 14.)));
          gl_FragColor = vec4(col, edge * .75 * uFade); }`}));
    m.rotation.x = -Math.PI / 2; m.position.y = 1.8; m.visible = false; m.renderOrder = 3; scene.add(m);
    return {mesh: m};
  });
  const meteorGeo = new THREE.IcosahedronGeometry(9, 1), markGeo = new THREE.RingGeometry(.8, 1, 40);
  function createMeteorView() {
    const obj = new THREE.Group();
    obj.add(new THREE.Mesh(meteorGeo, new THREE.MeshStandardMaterial({color: '#4a3020', emissive: '#ff6a1a', emissiveIntensity: 2.4, flatShading: true})));
    obj.add(new THREE.Mesh(new THREE.IcosahedronGeometry(14, 1), new THREE.MeshBasicMaterial({color: '#ffb05a', transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false})));
    const mark = new THREE.Mesh(markGeo, new THREE.MeshBasicMaterial({color: '#ff8a3a', transparent: true, opacity: .8, depthWrite: false, side: THREE.DoubleSide}));
    mark.rotation.x = -Math.PI / 2; mark.renderOrder = 3;
    scene.add(obj, mark);
    return {obj, mark};
  }

  // ---- Overlays (pause, damage flash) live in the DOM over the canvas ----
  const host = canvas.parentElement;
  const overlay = document.createElement('div');
  overlay.className = 'overlay3d';
  overlay.innerHTML = '<div class="pause3d"><strong>Battle paused</strong><span>Take a breath. Plan your next move.</span></div><div class="hurt3d"></div>';
  host?.insertBefore(overlay, canvas.nextSibling);
  const hurt = overlay.querySelector('.hurt3d'), pauseBox = overlay.querySelector('.pause3d');

  // ---- Camera framing ----
  let viewW = 1100, viewH = 720, fitDistance = 1200;
  const camTarget = new THREE.Vector3(0, 0, 20), camDir = new THREE.Vector3(0, Math.sin(.98), Math.cos(.98));
  const corners = [];
  for (const x of [-W / 2, W / 2]) for (const z of [-H / 2, H / 2]) for (const y of [0, 70]) corners.push(new THREE.Vector3(x, y, z));
  function fits(d) {
    camera.position.copy(camTarget).addScaledVector(camDir, d); camera.lookAt(camTarget); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
    return corners.every(c => { const p = c.clone().project(camera); return Math.abs(p.x) <= .99 && Math.abs(p.y) <= .99; });
  }
  function fitCamera() {
    camera.aspect = viewW / viewH;
    for (let pass = 0; pass < 2; pass++) {
      let lo = 200, hi = 6000;
      for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
      fitDistance = hi; fits(hi);
      // Centre the map vertically on screen.
      const ys = corners.filter(c => c.y === 0).map(c => c.clone().project(camera).y), mid = (Math.max(...ys) + Math.min(...ys)) / 2;
      camTarget.z += mid * -H * .35;
    }
    fx.setScale(viewH * renderer.getPixelRatio() * 1.1);
  }
  function resize() {
    const r = canvas.getBoundingClientRect?.() ?? {width: 1100, height: 720};
    viewW = Math.max(1, Math.round(r.width || 1100)); viewH = Math.max(1, Math.round(r.height || 720));
    renderer.setSize(viewW, viewH, false);
    composer.setSize(viewW, viewH);
    bloom.resolution.set(viewW / 2, viewH / 2);
    fitCamera();
  }
  resize();
  const observer = window.ResizeObserver ? new window.ResizeObserver(resize) : null;
  observer?.observe(canvas);

  // Subtle parallax that follows the pointer, plus screen shake.
  const pointer = new THREE.Vector2();
  const onMove = e => { const r = canvas.getBoundingClientRect(); pointer.set((e.clientX - r.left) / r.width - .5, (e.clientY - r.top) / r.height - .5); };
  canvas.addEventListener('pointermove', onMove);
  let shake = 0, intro = 0, clock = 0, victoryTime = -1, defeated = false;
  const reducedMotion = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) intro = 1;
  // Adaptive quality: if frames are slow, drop resolution, then bloom and shadow detail.
  let quality = 2, slowTime = 0;
  function adaptQuality(realDt) {
    if (intro < 1 || quality === 0) return;
    slowTime = realDt > 1 / 32 ? slowTime + realDt : Math.max(0, slowTime - realDt * .5);
    if (slowTime < 3) return;
    slowTime = 0; quality--;
    if (quality === 1) { renderer.setPixelRatio(Math.min(1, pixelRatio)); resize(); }
    if (quality === 0) { bloom.enabled = false; sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  }
  const shakeOffset = new THREE.Vector3();
  const addShake = v => { if (!reducedMotion) shake = Math.min(14, shake + v); };

  // ---- Simulation events -> visuals ----
  const offs = [];
  const on = (type, fn) => offs.push(game.on(type, fn));
  const chest = v => (v?.model.height ?? 24) * .6;
  on('built', ({tower}) => {
    const p = toWorld(...game.sites[tower.site]), c = types[tower.type].color;
    fx.dust(p.x, p.z, 16); fx.ring(p.x, p.z, c, 50, .6); fx.spark(p.x, 10, p.z, c, 18, 70);
  });
  on('upgraded', ({tower}) => {
    const p = toWorld(...game.sites[tower.site]), c = types[tower.type].color;
    fx.ring(p.x, p.z, '#ffe08a', 60, .7); fx.flash(p.x, 40, p.z, '#ffe08a', 50, .4);
    for (let i = 0; i < 26; i++) fx.trail(p.x + (Math.random() - .5) * 40, 10 + Math.random() * 20, p.z + (Math.random() - .5) * 40, i % 2 ? c : '#ffe08a', 8, 1.2, {vy: 40 + Math.random() * 50});
  });
  on('sold', ({tower, refund}) => { const p = toWorld(...game.sites[tower.site]); fx.dust(p.x, p.z, 20); fx.text(p.x, 50, p.z, '+' + refund, '#ffe08a'); });
  on('shot', ({shot, tower, soldier}) => {
    if (soldier) { const sv = soldierViews.get(soldier.id); if (sv) sv.model.attack = 1; shotViews.set(shot.id, createShotView(shot, tower, soldier)); return; }
    const v = towerViews.get(tower.id);
    if (v) { v.state.fire = .25; v.state.yaw = Math.atan2(Math.cos(tower.aim), Math.sin(tower.aim)); }
    shotViews.set(shot.id, createShotView(shot, tower));
    const sv = shotViews.get(shot.id), s = sv.start;
    if (shot.type === 2) { fx.smoke(s.x, s.y, s.z, 4, {color: '#9a978a', alpha: .55}); fx.spark(s.x, s.y, s.z, '#ffd27a', 8, 60, {gravity: 0}); fx.flash(s.x, s.y, s.z, '#ffbf6a', 25, .12); addShake(.6); }
    if (shot.type === 1) fx.spark(s.x, s.y, s.z, types[1].color, 6, 30, {gravity: 0});
    if (shot.type === 3) { const p = toWorld(...game.sites[tower.site]); fx.ring(p.x, p.z, '#bff3ff', 34, .4, 9); }
  });
  on('impact', ({shot, hit, splash}) => {
    const hv = hit && enemyViews.get(hit.id);
    const p = toWorld(shot.tx, shot.ty), y = hv ? chest(hv) + (hit.flying ? hv.model.root.position.y : 0) : 8;
    if (shot.crit) fx.text(p.x, y + 26, p.z, 'CRIT ' + Math.round(shot.damage), '#ffd76a', {size: 15});
    if (splash) {
      fx.explosion(p.x, p.z, splash); addShake(shot.spec === 'mortar' ? 3.5 : 2.2);
      if (shot.spec === 'fire') { fx.flash(p.x, 20, p.z, '#ff6a2a', 90, .4); fx.spark(p.x, 6, p.z, '#ff5a1a', 26, 90, {gravity: 60}); }
      for (const e of game.enemies) if (Math.hypot(e.x - shot.tx, e.y - shot.ty) < splash) { const v = enemyViews.get(e.id); if (v) v.model.flash = .12; }
      return;
    }
    if (shot.spec === 'hex' && hv) { fx.ring(p.x, p.z, '#b070ff', 26, .5); fx.spark(p.x, y, p.z, '#c890ff', 12, 50, {gravity: -20}); }
    if (shot.spec === 'rime' && hv) { fx.spark(p.x, y, p.z, '#ffffff', 18, 90, {gravity: 120}); addShake(.8); }
    if (hv) hv.model.flash = .12;
    if (shot.type === 0) fx.spark(p.x, y, p.z, '#ffe0a0', 6, 50);
    if (shot.type === 1) { fx.spark(p.x, y, p.z, '#d9c2ff', 14, 70, {gravity: 20}); fx.ring(p.x, p.z, types[1].color, 22, .35); fx.flash(p.x, y + 10, p.z, '#b48cff', 30, .2); }
    if (shot.type === 3) { fx.spark(p.x, y, p.z, '#d8fbff', 12, 55, {gravity: 60}); fx.ring(p.x, p.z, '#9adbe6', 30, .45); fx.smoke(p.x, 2, p.z, 2, {color: '#e6f6f8', alpha: .35}); }
  });
  on('killed', ({enemy}) => {
    const v = enemyViews.get(enemy.id); if (!v) return;
    const p = v.model.root.position, boss = enemy.kind === 'boss';
    fx.spark(p.x, chest(v), p.z, game.enemyTypes[enemy.kind].body, boss ? 60 : 14, boss ? 140 : 70);
    fx.spark(p.x, chest(v), p.z, '#ffe08a', boss ? 30 : 6, 50, {gravity: 40, size: 6});
    fx.dust(p.x, p.z, boss ? 30 : 6);
    fx.text(p.x, v.model.height + 18, p.z, '+' + game.enemyTypes[enemy.kind].bounty, '#ffe08a', {size: boss ? 26 : 16});
    if (boss) { fx.explosion(p.x, p.z, 90); addShake(8); }
    enemyViews.delete(enemy.id);
    scene.remove(v.bar);
    corpses.push({v, t: 0, yaw: v.yaw, lift: enemy.flying ? v.model.root.position.y : 0});
  });
  on('leak', ({enemy}) => {
    const v = enemyViews.get(enemy.id);
    if (v) { disposeEnemyView(v); enemyViews.delete(enemy.id); }
    fx.flash(world.gate.x, 30, world.gate.z, '#ff4a3a', 80, .4); fx.spark(world.gate.x, 20, world.gate.z, '#ff6b4a', 20, 80);
    addShake(enemy.kind === 'boss' ? 10 : 4);
    hurt.classList.remove('on'); void hurt.offsetWidth; hurt.classList.add('on');
  });
  on('spawned', ({enemy}) => { if (enemy.kind === 'boss') { const p = toWorld(...game.level.path[1]); fx.ring(p.x, p.z, '#b26bff', 120, 1.2); addShake(6); } });
  const enemyPos = e => { const v = enemyViews.get(e.id), p = toWorld(e.x, e.y); return {x: p.x, z: p.z, y: v ? chest(v) + v.model.root.position.y : 14, v}; };
  on('chain', ({points, tower}) => {
    const tv = towerViews.get(tower.id), s = toWorld(...game.sites[tower.site]);
    const pts = [{x: s.x, y: tv ? tv.model.top : 60, z: s.z}, ...points.map(q => { const e = game.enemies.find(e => Math.abs(e.x - q.x) < .01 && Math.abs(e.y - q.y) < .01), w = toWorld(q.x, q.y); return {x: w.x, y: e ? enemyPos(e).y : 14, z: w.z}; })];
    fx.bolt(pts);
    for (const q of pts.slice(1)) fx.spark(q.x, q.y, q.z, '#e6dcff', 8, 60, {gravity: 0});
  });
  on('pulse', ({tower, enemies}) => {
    const p = toWorld(...game.sites[tower.site]), r = game.towerRange(tower);
    fx.ring(p.x, p.z, '#ffffff', r, .7); fx.ring(p.x, p.z, '#9adbe6', r * .75, .9, 2); fx.flash(p.x, 60, p.z, '#bff3ff', 120, .5);
    for (let i = 0; i < 60; i++) { const a = Math.random() * Math.PI * 2, d = Math.random() * r; fx.trail(p.x + Math.cos(a) * d, 4, p.z + Math.sin(a) * d, '#d8fbff', 8, .9, {vy: 25}); }
    for (const e of enemies) { const q = enemyPos(e); fx.spark(q.x, q.y, q.z, '#ffffff', 6, 40); }
  });
  on('heal', ({enemy, targets}) => {
    if (!targets.length) return;
    const q = enemyPos(enemy); fx.ring(q.x, q.z, '#8cf07a', 75, .8); fx.flash(q.x, 30, q.z, '#8cf07a', 40, .3);
    for (const o of targets) { const t = enemyPos(o); for (let i = 0; i < 5; i++) fx.trail(t.x + (Math.random() - .5) * 14, t.y - 6 + Math.random() * 10, t.z + (Math.random() - .5) * 14, '#9cf08a', 7, .9, {vy: 30}); }
  });
  on('shieldBroken', ({enemy}) => { const q = enemyPos(enemy); fx.spark(q.x, q.y, q.z, '#e6eef4', 22, 90); fx.text(q.x, q.y + 30, q.z, 'SHIELD BROKEN', '#e6eef4', {size: 11}); });
  on('enraged', ({enemy}) => { const q = enemyPos(enemy); fx.ring(q.x, q.z, '#ff4a2a', 110, 1); fx.flash(q.x, 40, q.z, '#ff4a2a', 160, .6); fx.text(q.x, q.y + 70, q.z, 'ENRAGED!', '#ff6a4a', {size: 22, life: 1.6}); addShake(7); });
  on('meteorImpact', ({meteor: m}) => {
    const p = toWorld(m.x, m.y), mv = meteorViews.get(m.id);
    if (mv) { scene.remove(mv.obj, mv.mark); meteorViews.delete(m.id); }
    fx.explosion(p.x, p.z, game.spells.meteor.splash); fx.flash(p.x, 30, p.z, '#ff8a3a', 200, .5); fx.spark(p.x, 10, p.z, '#fff0b0', 30, 160, {gravity: 200, size: 10});
    addShake(6);
  });
  on('soldierHit', ({soldier, enemy}) => { const v = soldierViews.get(soldier.id); if (v) v.model.attack = 1; const q = enemyPos(enemy); fx.spark(q.x, q.y, q.z, '#fff4d8', 4, 40); const ev = enemyViews.get(enemy.id); if (ev) ev.model.flash = .1; });
  on('enemyAttack', ({enemy, splash}) => {
    const v = enemyViews.get(enemy.id); if (v) v.model.attack = 1;
    const b = enemy.blocker; if (b) { const sv = soldierViews.get(b.id); if (sv) sv.model.flash = .15; }
    if (splash && b) { const p = toWorld(b.x, b.y); fx.explosion(p.x, p.z, 32); addShake(1.5); }
  });
  on('soldierDied', ({soldier}) => {
    const v = soldierViews.get(soldier.id); if (!v) return;
    const p = v.model.root.position; fx.spark(p.x, 12, p.z, '#c9b48a', 12, 50); fx.dust(p.x, p.z, 6);
    soldierViews.delete(soldier.id); fallen.push({v, t: 0});
  });
  on('soldierSpawned', ({soldier}) => { const p = toWorld(soldier.x, soldier.y); fx.ring(p.x, p.z, '#e6c27a', 22, .4); });
  on('soldierExpired', ({soldier}) => { const v = soldierViews.get(soldier.id); if (!v) return; const p = v.model.root.position; fx.spark(p.x, 12, p.z, '#f0d890', 14, 40, {gravity: -30}); scene.remove(v.model.root, v.bar); soldierViews.delete(soldier.id); });
  on('rally', ({tower}) => { const p = toWorld(tower.rally.x, tower.rally.y); fx.ring(p.x, p.z, '#e6c27a', 34, .6); fx.dust(p.x, p.z, 6); });
  on('specialized', ({tower, spec}) => {
    const p = toWorld(...game.sites[tower.site]);
    fx.ring(p.x, p.z, '#ffe08a', 90, 1); fx.flash(p.x, 60, p.z, '#ffe08a', 140, .7);
    fx.spark(p.x, 30, p.z, '#ffe08a', 50, 110, {gravity: 40, size: 8});
    fx.text(p.x, 110, p.z, '★ ' + spec.name, '#ffe08a', {size: 18, life: 1.8});
  });
  on('spellCast', ({id, x, y}) => {
    const p = toWorld(x, y);
    if (id === 'militia') { fx.ring(p.x, p.z, '#e6c27a', 46, .7); fx.spark(p.x, 30, p.z, '#f0d890', 30, 70, {gravity: 80}); fx.flash(p.x, 40, p.z, '#ffe08a', 80, .4); }
    if (id === 'meteor') { fx.ring(p.x, p.z, '#ff8a3a', game.spells.meteor.radius, .9); }
  });
  on('victory', () => { victoryTime = 0; });
  on('defeat', () => { defeated = true; });
  on('reset', () => {
    for (const v of towerViews.values()) { scene.remove(v.model.group, v.proxy); } towerViews.clear();
    for (const v of enemyViews.values()) disposeEnemyView(v); enemyViews.clear();
    for (const s of shotViews.values()) scene.remove(s.obj); shotViews.clear();
    for (const c of corpses) scene.remove(c.v.model.root); corpses.length = 0;
    for (const s of sinking) scene.remove(s.group); sinking.length = 0;
    for (const v of soldierViews.values()) scene.remove(v.model.root, v.bar); soldierViews.clear();
    for (const f of fallen) scene.remove(f.v.model.root, f.v.bar); fallen.length = 0;
    for (const f of flags.values()) scene.remove(f.group); flags.clear();
    for (const m of meteorViews.values()) scene.remove(m.obj, m.mark); meteorViews.clear();
    for (const z of zoneViews) z.mesh.visible = false;
    fx.clear(); victoryTime = -1; defeated = false;
  });

  // ---- Per-frame sync (gameplay-time animation) ----
  const v3 = new THREE.Vector3();
  function update(dt) {
    clock += dt;
    // Towers
    const alive = new Set();
    for (const t of game.towers) {
      alive.add(t.id);
      let v = towerViews.get(t.id);
      if (!v) { v = createTowerView(t); towerViews.set(t.id, v); }
      if (v.level !== t.level + ':' + t.spec) { // upgrade: swap the model with a pop
        scene.remove(v.model.group);
        const model = buildTowerModel(t.type, t.level, types[t.type].color, game.specOf(t)?.id);
        model.group.position.copy(v.model.group.position); scene.add(model.group);
        v.model = model; v.level = t.level + ':' + t.spec; v.anim = 'upgrade'; v.animT = 0; v.proxy.scale.y = model.top + 20;
      }
      if (v.anim) {
        v.animT += dt;
        const k = clamp01(v.animT / (v.anim === 'build' ? .55 : .4));
        if (v.anim === 'build') { v.model.group.scale.set(1, Math.max(.01, ease.outBack(k)), 1); v.model.group.position.y = (1 - k) * -6; }
        else v.model.group.scale.setScalar(1 + Math.sin(k * Math.PI) * .12);
        if (k >= 1) { v.anim = null; v.model.group.scale.setScalar(1); v.model.group.position.y = 0; }
      }
      const yaw = v.state.yaw ?? 0;
      v.state.smoothYaw = lerpAngle(v.state.smoothYaw ?? yaw, yaw, 1 - Math.exp(-dt * 12));
      animateTower(v.model, t.type, v.state, clock, dt);
    }
    for (const [id, v] of towerViews) if (!alive.has(id)) { removeTowerView(v); towerViews.delete(id); }
    for (let i = sinking.length - 1; i >= 0; i--) {
      const s = sinking[i]; s.t += dt; const k = clamp01(s.t / .4);
      s.group.scale.set(1 - k * .3, Math.max(.01, 1 - ease.inCubic(k)), 1 - k * .3);
      if (k >= 1) { scene.remove(s.group); sinking.splice(i, 1); }
    }

    // Enemies
    for (const e of game.enemies) {
      let v = enemyViews.get(e.id);
      if (!v) { v = createEnemyView(e); enemyViews.set(e.id, v); }
      const p = toWorld(e.x, e.y), dx = p.x - v.x, dz = p.z - v.z, moved = Math.hypot(dx, dz);
      if (moved > .01) v.yaw = lerpAngle(v.yaw, Math.atan2(dx, dz), 1 - Math.exp(-dt * 10));
      v.x = p.x; v.z = p.z;
      v.spawn = Math.min(1, v.spawn + dt * 4);
      const root = v.model.root;
      const lift = e.flying ? 42 + Math.sin(clock * 3 + e.phase) * 5 : 0;
      root.position.set(p.x, lift, p.z); root.rotation.y = v.yaw;
      root.scale.setScalar(v.model.style.scale * ease.outBack(v.spawn));
      animateEnemy(v.model, e, clock, dt, moved > .01);
      const hp = Math.max(0, e.hp / e.max);
      v.fill.scale.x = Math.max(.001, v.width * hp); v.fill.position.x = -v.width * (1 - hp) / 2;
      v.fill.material.color.set(hp > .4 ? '#c2db7d' : '#df9277');
      v.bar.position.set(p.x, v.model.height + 12 + lift, p.z);
      if (v.shieldFill) { const sh = e.shieldMax ? e.shield / e.shieldMax : 0; v.shieldFill.visible = sh > 0; v.shieldFill.scale.x = Math.max(.001, v.width * sh); v.shieldFill.position.x = -v.width * (1 - sh) / 2; }
      if (e.enraged && Math.random() < dt * 20) fx.trail(p.x + (Math.random() - .5) * 30, Math.random() * v.model.height, p.z + (Math.random() - .5) * 30, '#ff5a3a', 8, .5, {vy: 30});
      if (e.slowAmt > 0 && Math.random() < dt * 6) fx.trail(p.x, 4 + Math.random() * v.model.height, p.z, '#bff3ff', 5, .6, {vy: 10});
      if (e.kind === 'boss' && Math.random() < dt * 3) fx.dust(p.x, p.z, 2, '#7c6b8f');
    }
    for (let i = corpses.length - 1; i >= 0; i--) {
      const c = corpses[i]; c.t += dt; const k = clamp01(c.t / .9), root = c.v.model.root;
      root.rotation.x = -ease.outCubic(clamp01(c.t / .35)) * Math.PI / 2;
      root.position.y = c.lift ? Math.max(0, c.lift * (1 - ease.inCubic(clamp01(c.t / .5)))) : -Math.max(0, k - .45) * 30;
      if (k >= 1) { scene.remove(root); corpses.splice(i, 1); }
    }

    // Soldiers
    const liveSoldiers = new Set();
    for (const s of game.soldiers) {
      if (s.dead) continue;
      liveSoldiers.add(s.id);
      let v = soldierViews.get(s.id);
      const t = s.towerId ? game.towers.find(x => x.id === s.towerId) : null, heavy = !!t && game.specOf(t)?.id === 'shieldwall';
      if (v && (v.heavy !== heavy || v.model.kind !== s.kind)) { scene.remove(v.model.root, v.bar); v = null; }
      if (!v) { v = createSoldierView(s); soldierViews.set(s.id, v); }
      const p = toWorld(s.x, s.y), dx = p.x - v.x, dz = p.z - v.z, moved = Math.hypot(dx, dz);
      const face = s.target ? Math.atan2(toWorld(s.target.x, s.target.y).x - p.x, toWorld(s.target.x, s.target.y).z - p.z) : moved > .01 ? Math.atan2(dx, dz) : v.yaw;
      v.yaw = lerpAngle(v.yaw, face, 1 - Math.exp(-dt * 10));
      v.x = p.x; v.z = p.z; v.spawn = Math.min(1, v.spawn + dt * 4);
      v.model.root.position.set(p.x, 0, p.z); v.model.root.rotation.y = v.yaw;
      v.model.root.scale.setScalar((v.heavy ? 1.65 : s.kind === 'militia' ? 1.4 : 1.5) * ease.outBack(v.spawn));
      animateSoldier(v.model, s, clock, dt, moved > .01);
      const hp = Math.max(0, s.hp / s.max);
      v.bar.visible = hp < .999;
      v.fill.scale.x = Math.max(.001, 16 * hp); v.fill.position.x = -16 * (1 - hp) / 2;
      v.bar.position.set(p.x, v.model.height + 8, p.z);
      v.bar.quaternion.copy(camera.quaternion);
      if (s.kind === 'militia' && s.life < 2 && Math.random() < dt * 10) fx.trail(p.x, 10, p.z, '#f0d890', 5, .5, {vy: 20});
    }
    for (const [id, v] of soldierViews) if (!liveSoldiers.has(id)) { scene.remove(v.model.root, v.bar); soldierViews.delete(id); }
    for (let i = fallen.length - 1; i >= 0; i--) {
      const f = fallen[i]; f.t += dt; const k = clamp01(f.t / .8), root = f.v.model.root;
      f.v.bar.visible = false;
      root.rotation.x = -ease.outCubic(clamp01(f.t / .3)) * Math.PI / 2;
      root.position.y = -Math.max(0, k - .5) * 20;
      if (k >= 1) { scene.remove(root, f.v.bar); fallen.splice(i, 1); }
    }

    // Rally flags
    const barracks = new Set();
    for (const t of game.towers) if (t.rally) {
      barracks.add(t.id);
      let f = flags.get(t.id);
      if (!f) { f = buildRallyFlag(types[t.type].color); scene.add(f.group); flags.set(t.id, f); }
      const p = toWorld(t.rally.x, t.rally.y); f.group.position.set(p.x + 16, 0, p.z - 10);
    }
    for (const [id, f] of flags) if (!barracks.has(id)) { scene.remove(f.group); flags.delete(id); }

    // Burning ground
    zoneViews.forEach((zv, i) => {
      const z = game.zones[i];
      zv.mesh.visible = !!z;
      if (!z) return;
      const p = toWorld(z.x, z.y);
      zv.mesh.position.set(p.x, 1.8 + i * .05, p.z); zv.mesh.scale.setScalar(z.radius);
      zv.mesh.material.uniforms.uTime.value = clock + i * 3; zv.mesh.material.uniforms.uFade.value = Math.min(1, z.time / .5, (z.max - z.time) / .15 + .2);
      if (Math.random() < dt * 30) { const a = Math.random() * Math.PI * 2, d = Math.random() * z.radius * .8; fx.trail(p.x + Math.cos(a) * d, 3, p.z + Math.sin(a) * d, Math.random() > .5 ? '#ffb040' : '#ff6a30', 9, .6, {vy: 45}); }
      if (Math.random() < dt * 4) fx.smoke(p.x, 6, p.z, 1, {color: '#4a3a30', alpha: .3});
    });

    // Meteors falling from the sky
    for (const m of game.meteors) {
      let mv = meteorViews.get(m.id);
      if (!mv) { mv = createMeteorView(); meteorViews.set(m.id, mv); }
      const k = 1 - m.t / m.total, p = toWorld(m.x, m.y), h = (1 - k) * 520;
      mv.obj.position.set(p.x - h * .35, h + 6, p.z - h * .25);
      mv.obj.rotation.x += dt * 4; mv.obj.rotation.y += dt * 3;
      mv.mark.position.set(p.x, 1.6, p.z); mv.mark.scale.setScalar(40 * (1.5 - k * .6)); mv.mark.material.opacity = .3 + k * .6;
      if (Math.random() < .9) { fx.trail(mv.obj.position.x, mv.obj.position.y, mv.obj.position.z, Math.random() > .4 ? '#ffb05a' : '#ff5a1a', 22, .4); fx.smokeTrail(mv.obj.position.x, mv.obj.position.y + 6, mv.obj.position.z); }
    }
    const liveMeteors = new Set(game.meteors.map(m => m.id));
    for (const [id, mv] of meteorViews) if (!liveMeteors.has(id)) { scene.remove(mv.obj, mv.mark); meteorViews.delete(id); }

    // Projectiles
    const liveShots = new Set();
    for (const s of game.shots) {
      liveShots.add(s.id);
      const sv = shotViews.get(s.id) ?? (shotViews.set(s.id, createShotView(s, null)), shotViews.get(s.id));
      const target = enemyViews.get(s.enemy.id), endY = target ? chest(target) + target.model.root.position.y : 10;
      const dist = Math.hypot(s.tx - s.x, s.ty - s.y), k = clamp01(1 - dist / sv.startDist);
      const ground = toWorld(s.x, s.y + 35 * (1 - k));
      const arc = s.type === 2 ? 70 : s.type === 0 ? 14 : 6;
      // Blend from the tower's muzzle/top to the target while arcing over the battlefield.
      v3.set(THREE.MathUtils.lerp(sv.start.x, ground.x, Math.min(1, k * 4)), THREE.MathUtils.lerp(sv.start.y, endY, k) + Math.sin(k * Math.PI) * arc,
        THREE.MathUtils.lerp(sv.start.z, ground.z, Math.min(1, k * 4)));
      sv.obj.position.copy(v3);
      if (v3.distanceToSquared(sv.prev) > .01) sv.obj.lookAt(v3.clone().multiplyScalar(2).sub(sv.prev));
      if (s.type === 3 || s.type === 1) sv.obj.rotation.z += dt * 10;
      sv.emit += dt;
      const every = s.type === 2 ? .012 : .016;
      while (sv.emit > every) {
        sv.emit -= every;
        if (s.type === 0) fx.trail(v3.x, v3.y, v3.z, '#ffe7b0', 3.5, .18);
        else if (s.type === 1) fx.trail(v3.x, v3.y, v3.z, types[1].color, 9, .4);
        else if (s.type === 2) { fx.trail(v3.x, v3.y, v3.z, '#ff9a4a', 6, .3, {vy: 8}); fx.smokeTrail(v3.x, v3.y, v3.z); }
        else fx.trail(v3.x, v3.y, v3.z, '#bff3ff', 7, .45);
      }
      sv.prev.copy(v3);
    }
    for (const [id, sv] of shotViews) if (!liveShots.has(id)) { scene.remove(sv.obj); shotViews.delete(id); }

    // Victory fireworks over the castle; smoke if the castle fell.
    if (victoryTime >= 0 && victoryTime < 6) {
      victoryTime += dt;
      if (Math.random() < dt * 5) {
        const c = world.castle.position, colors = ['#ffe08a', '#bd9ee7', '#9adbe6', '#ccdf87', '#e8ae6e'];
        const x = c.x + (Math.random() - .5) * 260, z = c.z + (Math.random() - .5) * 200, y = 160 + Math.random() * 90, col = colors[Math.floor(Math.random() * colors.length)];
        fx.spark(x, y, z, col, 46, 110, {gravity: 40, life: 1.2, maxLife: 1.2, size: 8, floor: false}); fx.flash(x, y, z, col, 60, .4);
      }
    }
    if (defeated && Math.random() < dt * 8) { const c = world.castle.position; fx.smoke(c.x + (Math.random() - .5) * 60, 60, c.z + (Math.random() - .5) * 60, 1, {color: '#3a3532', alpha: .6}); }

    fx.update(dt);
  }

  // ---- Draw (real time: camera, hover, ambient motion) ----
  let ambient = 0;
  function draw(view, realDt = 1 / 60) {
    ambient += realDt;
    intro = Math.min(1, intro + realDt / 2.4);
    adaptQuality(realDt);
    const k = ease.outCubic(intro);
    shake *= Math.exp(-realDt * 6);
    shakeOffset.set((Math.random() - .5) * shake, (Math.random() - .5) * shake * .6, (Math.random() - .5) * shake);
    const orbit = (1 - k) * .55, dist = fitDistance * (1 + (1 - k) * .45);
    const dir = camDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), orbit);
    camera.position.copy(camTarget).addScaledVector(dir, dist).add(shakeOffset);
    if (!reducedMotion) { camera.position.x += pointer.x * 14 * k; camera.position.y -= pointer.y * 8 * k; }
    camera.lookAt(camTarget.x + shakeOffset.x * .5, camTarget.y, camTarget.z + shakeOffset.z * .5);

    world.update(ambient, view, i => !!game.towerAt(i));

    // Motes drift
    const mp = moteGeo.attributes.position.array;
    for (let i = 0; i < moteCount; i++) {
      mp[i * 3] += Math.sin(ambient * .3 + moteSeed[i]) * .15; mp[i * 3 + 1] += Math.sin(ambient * .7 + moteSeed[i] * 2) * .08; mp[i * 3 + 2] += Math.cos(ambient * .25 + moteSeed[i]) * .12;
    }
    moteGeo.attributes.position.needsUpdate = true;

    // Range previews
    const focused = [];
    if (view.selected !== null && game.towerAt(view.selected)) focused.push(view.selected);
    if (view.hovered >= 0 && !focused.includes(view.hovered)) focused.push(view.hovered);
    ranges.forEach((r, i) => {
      const site = focused[i];
      if (site === undefined) { r.g.visible = r.label.visible = false; return; }
      const t = game.towerAt(site), spec = types[t ? t.type : view.choice], radius = t ? game.towerRange(t) : spec.range;
      const preview = t && site === view.selected && view.upgradePreview && t.level < game.rules.maxLevel, step = game.rules.rangePerLevel;
      const p = toWorld(...game.sites[site]);
      r.g.visible = r.label.visible = true;
      r.g.position.set(p.x, 1.5 + i * .2, p.z);
      for (const m of [r.fill, r.edge, r.dash]) { m.scale.setScalar(radius); m.material.color.set(spec.color); }
      r.dash.rotation.z = ambient * .25;
      r.fill.material.opacity = .09 + Math.sin(ambient * 3) * .02;
      r.preview.visible = !!preview; r.preview.scale.setScalar(radius + step);
      const text = (t ? 'RANGE ' : 'BUILD RANGE ') + radius + (preview ? ' → ' + (radius + step) : '');
      if (r.text !== text + spec.color) {
        r.text = text + spec.color;
        const tex = textTexture(text, {color: spec.color, bg: '#17281de8', font: '800 26px "DM Sans", sans-serif'});
        r.label.material.map = tex; r.label.material.needsUpdate = true;
        r.label.scale.set(21 * tex.userData.aspect, 21, 1);
      }
      r.label.position.set(p.x, 6, p.z + radius);
    });

    const selected = view.selected !== null ? game.towerAt(view.selected) : null;
    selRing.visible = !!selected;
    if (selected) {
      const p = toWorld(...game.sites[selected.site]);
      selRing.position.set(p.x, 2 + Math.sin(ambient * 4) * .5, p.z);
      selRing.material.color.set(types[selected.type].color); selRing.material.emissive.set(types[selected.type].color);
      selRing.material.emissiveIntensity = 1.2 + Math.sin(ambient * 4) * .4;
    }
    for (const v of enemyViews.values()) v.bar.quaternion.copy(camera.quaternion);
    for (const [id, f] of flags) { const t = game.towers.find(x => x.id === id); animateRallyFlag(f, ambient, !!t && (view.selected === t.site || view.targeting?.towerId === id)); }

    // Spell / rally targeting circle under the pointer
    const tg = view.targeting;
    aim.g.visible = !!tg && tg.x !== undefined;
    if (aim.g.visible) {
      const p = toWorld(tg.x, tg.y), color = !tg.valid ? '#e06a5a' : tg.id === 'meteor' ? '#ffb35a' : '#e6c27a';
      aim.g.position.set(p.x, 2.2, p.z);
      for (const m of [aim.fill, aim.edge, aim.dash]) { m.scale.setScalar(tg.radius); m.material.color.set(color); }
      aim.fill.material.opacity = .18 + Math.sin(ambient * 6) * .05; aim.dash.rotation.z = -ambient * .8;
    }
    if (tg?.kind === 'rally') {
      const t = game.towers.find(x => x.id === tg.towerId);
      if (t) { // show the barracks reach while choosing
        const r = ranges[1], p = toWorld(...game.sites[t.site]), radius = game.towerRange(t);
        r.g.visible = true; r.label.visible = false; r.g.position.set(p.x, 1.6, p.z); r.preview.visible = false;
        for (const m of [r.fill, r.edge, r.dash]) { m.scale.setScalar(radius); m.material.color.set('#e6c27a'); }
      }
    }

    canvas.style.filter = view.paused && !game.ended ? 'saturate(.45) brightness(.72)' : '';
    pauseBox.classList.toggle('on', !!(view.paused && !game.ended));
    composer.render();
  }

  // ---- Picking: raycast towers first, then the ground plane ----
  const raycaster = new THREE.Raycaster(), groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), ndc = new THREE.Vector2();
  function pick(e, rect) {
    ndc.set((e.clientX - rect.left) / rect.width * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const proxies = [...towerViews.values()].map(v => v.proxy);
    const hit = raycaster.intersectObjects(proxies, false)[0];
    const g = raycaster.ray.intersectPlane(groundPlane, new THREE.Vector3());
    const point = g ? {x: g.x + W / 2, y: g.z + H / 2} : {x: -1e4, y: -1e4};
    if (hit) return {point, site: hit.object.userData.site};
    const site = game.sites.findIndex(s => Math.hypot(s[0] - point.x, s[1] - point.y) < 34);
    return {point, site};
  }

  function dispose() {
    offs.forEach(off => off()); observer?.disconnect(); canvas.removeEventListener('pointermove', onMove);
    overlay.remove(); renderer.dispose(); composer.dispose?.();
  }

  return {kind: '3d', draw, update, pick, dispose, scene, camera, renderer, fx, get stats() { return {quality, towers: towerViews.size, enemies: enemyViews.size, shots: shotViews.size, particles: fx.count, calls: renderer.info.render.calls}; }};
}
