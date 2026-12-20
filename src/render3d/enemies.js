// Procedural, animated enemy models: humanoids (goblin, runner, brute, shaman, shield bearer, sapper, boss),
// a flying bat, and spiders (broodmother and spiderlings).
import * as THREE from 'three';
import {mat, glow, mesh} from './kit.js';

const SKIN = {goblin: '#9fb46e', runner: '#a9b979', brute: '#8fa074', boss: '#bc8c73', shaman: '#9db37a', shield: '#a3b279', sapper: '#a3b279'};
const STYLE = {
  goblin: {scale: 1.45, lean: 0, stride: .7, cadence: .26},
  runner: {scale: 1.4, lean: .35, stride: 1, cadence: .2},
  brute: {scale: 2.1, lean: .05, stride: .5, cadence: .3},
  boss: {scale: 3.1, lean: 0, stride: .45, cadence: .33},
  shaman: {scale: 1.55, lean: .1, stride: .55, cadence: .3},
  shield: {scale: 1.75, lean: .05, stride: .5, cadence: .3},
  sapper: {scale: 1.5, lean: .15, stride: .8, cadence: .24},
  bat: {scale: 1.6, lean: 0, stride: 0, cadence: .1},
  spider: {scale: 1.15, lean: 0, stride: .5, cadence: .12},
  brood: {scale: 2.1, lean: 0, stride: .4, cadence: .22},
};

// Status markers shared by every enemy model: curse glyph, ice block.
function addStatus(model, height) {
  const hex = new THREE.Group();
  hex.add(mesh(new THREE.TorusGeometry(5, .5, 4, 6), glow('#b070ff', 2.4), {rx: Math.PI / 2, cast: false}));
  hex.add(mesh(new THREE.OctahedronGeometry(1.6), glow('#e0c0ff', 2.4), {cast: false}));
  hex.position.y = height / model.style.scale + 6; hex.visible = false; model.root.add(hex);
  const ice = mesh(new THREE.BoxGeometry(18, height / model.style.scale + 4, 16), new THREE.MeshStandardMaterial({color: '#cdf3ff', emissive: '#6fc8dc', emissiveIntensity: .5,
    transparent: true, opacity: .45, roughness: .1, flatShading: true, depthWrite: false}), {y: (height / model.style.scale + 4) / 2, cast: false});
  ice.visible = false; model.root.add(ice);
  model.hex = hex; model.iceBlock = ice;
  return model;
}

function buildBat(kind, spec, st) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const bodyMat = mat(spec.body).clone(), wingMat = mat(spec.head, {side: THREE.DoubleSide}).clone();
  body.add(mesh(new THREE.SphereGeometry(4.5, 8, 6), bodyMat, {s: [1, .9, 1.3]}));
  const head = new THREE.Group(); head.position.set(0, 2, 5); body.add(head);
  head.add(mesh(new THREE.SphereGeometry(3, 7, 5), bodyMat));
  for (const sx of [-1, 1]) {
    head.add(mesh(new THREE.ConeGeometry(1.2, 4, 4), bodyMat, {x: sx * 1.8, y: 3, rz: sx * -.3}));
    head.add(mesh(new THREE.SphereGeometry(.7, 5, 4), glow('#ffde6a', 3), {x: sx * 1.2, y: .6, z: 2.6, cast: false}));
  }
  const wing = sx => {
    const pivot = new THREE.Group(); pivot.position.set(sx * 3, 1, 0);
    const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(sx * 9, 4), new THREE.Vector2(sx * 16, 1), new THREE.Vector2(sx * 12, -2), new THREE.Vector2(sx * 8, -1), new THREE.Vector2(sx * 4, -3)]);
    const geo = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
    pivot.add(mesh(geo, wingMat)); body.add(pivot); return pivot;
  };
  const arms = [wing(-1), wing(1)];
  root.scale.setScalar(st.scale);
  const model = {type: 'bat', root, body, head, legs: [], arms, flashMats: [bodyMat], style: st, height: 14 * st.scale, baseColors: [bodyMat.color.clone()]};
  return addStatus(model, model.height);
}

function buildSpider(kind, spec, st) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const bodyMat = mat(spec.body).clone(), legMat = mat(spec.head).clone();
  body.add(mesh(new THREE.SphereGeometry(6, 9, 7), bodyMat, {y: 7, z: -4, s: [1, .8, 1.15]}));
  body.add(mesh(new THREE.SphereGeometry(3.6, 8, 6), legMat, {y: 6, z: 3}));
  for (const sx of [-1, 1]) for (const k of [0, 1]) body.add(mesh(new THREE.SphereGeometry(.55, 4, 3), glow('#ff4a3a', 3), {x: sx * (1 + k * 1.2), y: 7.4 + k * .6, z: 6.2, cast: false}));
  if (kind === 'brood') {
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; body.add(mesh(new THREE.SphereGeometry(1.4, 6, 4), glow('#e8d8a0', .5), {x: Math.cos(a) * 3.5, y: 11.5, z: -4 + Math.sin(a) * 3.5, cast: false})); }
    body.add(mesh(new THREE.ConeGeometry(1.4, 4, 4), mat('#2a2018'), {y: 12, z: -9, rx: -.8}));
  }
  const legs = [];
  for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * 3, 7, 2 - i * 2.2);
    const upper = mesh(new THREE.BoxGeometry(8, 1, 1), legMat, {x: sx * 4, y: 2, rz: sx * .5});
    const lower = mesh(new THREE.BoxGeometry(1, 9, 1), legMat, {x: sx * 8, y: -2});
    pivot.add(upper, lower); pivot.rotation.y = sx * (i - 1.5) * .35;
    body.add(pivot); legs.push(pivot);
  }
  root.scale.setScalar(st.scale);
  const model = {type: 'spider', root, body, head: body, legs, arms: [], flashMats: [bodyMat, legMat], style: st, height: 14 * st.scale, baseColors: [bodyMat.color.clone(), legMat.color.clone()]};
  return addStatus(model, model.height);
}

export function buildEnemyModel(kind, spec) {
  const st = STYLE[kind] ?? STYLE.goblin;
  if (kind === 'bat') return buildBat(kind, spec, st);
  if (kind === 'spider' || kind === 'brood') return buildSpider(kind, spec, st);
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const bodyMat = mat(spec.body).clone(), skinMat = mat(SKIN[kind] ?? '#9fb46e').clone();
  const pants = mat('#473e30'), dark = mat('#2a3227');
  const flashMats = [bodyMat, skinMat];

  // Torso and head
  body.add(mesh(new THREE.BoxGeometry(10, 10, 7), bodyMat, {y: 13}));
  body.add(mesh(new THREE.BoxGeometry(10.6, 2, 7.6), mat('#5b4630'), {y: 9}));
  const head = new THREE.Group(); head.position.y = 22; body.add(head);
  head.add(mesh(new THREE.IcosahedronGeometry(5.4, 1), skinMat));
  for (const s of [-1, 1]) {
    head.add(mesh(new THREE.ConeGeometry(1.8, 7, 4), skinMat, {x: s * 6.5, y: 1, rz: s * -1.25}));
    head.add(mesh(new THREE.SphereGeometry(.9, 5, 4), glow(kind === 'boss' ? '#ff5a3c' : '#fff3b0', kind === 'boss' ? 3 : .6), {x: s * 2, y: .8, z: 4.6, cast: false}));
  }
  head.add(mesh(new THREE.ConeGeometry(1.2, 3, 4), skinMat, {y: -.5, z: 5.5, rx: Math.PI / 2}));

  // Limbs on pivots so they can swing
  const limb = (x, y, len, w, material) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
    pivot.add(mesh(new THREE.BoxGeometry(w, len, w), material, {y: -len / 2}));
    body.add(pivot); return pivot;
  };
  const legs = [limb(-2.6, 8.5, 8.5, 3.4, pants), limb(2.6, 8.5, 8.5, 3.4, pants)];
  const arms = [limb(-6.4, 17, 8, 2.8, skinMat), limb(6.4, 17, 8, 2.8, skinMat)];
  for (const leg of legs) leg.add(mesh(new THREE.BoxGeometry(3.8, 2, 5), dark, {y: -8.5, z: 1}));

  // Kind-specific gear
  if (kind === 'goblin') arms[1].add(mesh(new THREE.BoxGeometry(1, 7, 1.6), mat('#c9ccc4', {metalness: .6, roughness: .3}), {y: -10, z: 2, rx: 1.2}));
  if (kind === 'runner') {
    const scarf = mesh(new THREE.BoxGeometry(8, 1.5, 10), mat('#c4513b'), {y: 18, z: -5, rx: .3});
    body.add(scarf);
    head.add(mesh(new THREE.ConeGeometry(5.2, 4, 7), mat('#6b4a2c'), {y: 5}));
  }
  if (kind === 'brute' || kind === 'boss') {
    for (const s of [-1, 1]) body.add(mesh(new THREE.SphereGeometry(4, 6, 4, 0, 6.28, 0, 1.6), mat('#7d8a8b', {metalness: .4, roughness: .5}), {x: s * 6.5, y: 18}));
    body.add(mesh(new THREE.BoxGeometry(11, 7, 8), mat('#7d8a8b', {metalness: .35, roughness: .5}), {y: 14}));
  }
  if (kind === 'brute') {
    arms[0].add(mesh(new THREE.BoxGeometry(2, 13, 10), mat('#566466', {metalness: .3}), {x: -2.5, y: -7, z: 2}));
    arms[0].add(mesh(new THREE.CylinderGeometry(1.6, 1.6, 2.4, 6), mat('#c8b36a', {metalness: .6}), {x: -3.8, y: -7, z: 2, rz: Math.PI / 2}));
    arms[1].add(mesh(new THREE.CylinderGeometry(1, 2.6, 13, 6), mat('#6b5236'), {y: -11, z: 3, rx: 1.1}));
  }
  if (kind === 'boss') {
    for (const s of [-1, 1]) head.add(mesh(new THREE.ConeGeometry(1.6, 9, 5), mat('#efe3c7'), {x: s * 4, y: 6, rz: s * -.6}));
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; head.add(mesh(new THREE.ConeGeometry(1, 3.5, 4), glow('#e8c766', .6), {x: Math.cos(a) * 3.6, y: 5.6, z: Math.sin(a) * 3.6})); }
    const cape = mesh(new THREE.PlaneGeometry(12, 16, 1, 4), mat('#6e2433', {side: THREE.DoubleSide}), {y: 11, z: -4.4, rx: .15});
    body.add(cape);
    const axe = new THREE.Group();
    axe.add(mesh(new THREE.CylinderGeometry(.8, .8, 18, 5), mat('#5a4329')));
    axe.add(mesh(new THREE.BoxGeometry(1.2, 7, 8), mat('#b8bcb4', {metalness: .7, roughness: .3}), {y: 7, z: 3}));
    axe.position.set(0, -10, 3); axe.rotation.x = 1.2; arms[1].add(axe);
  }
  if (kind === 'shaman') {
    const staff = new THREE.Group();
    staff.add(mesh(new THREE.CylinderGeometry(.6, .7, 22, 5), mat('#6b5236')));
    staff.add(mesh(new THREE.IcosahedronGeometry(2.4, 0), glow('#8cf07a', 2.6), {y: 12, cast: false}));
    staff.position.set(0, -6, 2); staff.rotation.x = .3; arms[1].add(staff);
    for (let i = 0; i < 5; i++) head.add(mesh(new THREE.BoxGeometry(1, 6, .4), mat(['#c4513b', '#e8c766', '#4f9ac4'][i % 3]), {x: (i - 2) * 1.6, y: 6, z: -2, rz: (i - 2) * .25}));
    body.add(mesh(new THREE.ConeGeometry(7, 10, 7), mat('#4a6a78'), {y: 9}));
  }
  let shieldMesh = null;
  if (kind === 'shield') {
    shieldMesh = new THREE.Group();
    shieldMesh.add(mesh(new THREE.BoxGeometry(2, 18, 12), mat('#9aa8b0', {metalness: .5, roughness: .35})));
    shieldMesh.add(mesh(new THREE.BoxGeometry(2.4, 3, 3), mat('#e8c766', {metalness: .6})));
    shieldMesh.position.set(-3, -6, 5); shieldMesh.rotation.y = .5;
    arms[0].add(shieldMesh);
    head.add(mesh(new THREE.SphereGeometry(5.8, 8, 5, 0, Math.PI * 2, 0, 1.5), mat('#7d8a8b', {metalness: .4}), {y: .6}));
    arms[1].add(mesh(new THREE.BoxGeometry(1, 9, 1.4), mat('#c9ccc4', {metalness: .6, roughness: .3}), {y: -11, z: 2, rx: 1.2}));
  }
  if (kind === 'sapper') {
    body.add(mesh(new THREE.BoxGeometry(8, 9, 5), mat('#6b4a2c'), {y: 14, z: -5.5}));
    for (const x of [-2.5, 2.5]) body.add(mesh(new THREE.SphereGeometry(2.4, 7, 5), mat('#2a2a2a'), {x, y: 20, z: -6}));
    arms[1].add(mesh(new THREE.SphereGeometry(2.6, 8, 6), mat('#2a2a2a'), {y: -9, z: 1}));
    arms[1].add(mesh(new THREE.SphereGeometry(.8, 5, 4), glow('#ffb040', 4), {y: -6, z: 1, cast: false}));
    head.add(mesh(new THREE.TorusGeometry(1.6, .5, 4, 8), mat('#c9a24a', {metalness: .5}), {x: -2, y: .8, z: 4.8}));
    head.add(mesh(new THREE.TorusGeometry(1.6, .5, 4, 8), mat('#c9a24a', {metalness: .5}), {x: 2, y: .8, z: 4.8}));
  }
  body.rotation.x = st.lean;
  root.scale.setScalar(st.scale);

  // Ice ring shown while slowed; boss aura ring
  const ice = mesh(new THREE.TorusGeometry(9, 1.1, 4, 18), glow('#a6e2ed', 1.4), {y: 1, rx: Math.PI / 2, cast: false});
  ice.visible = false; root.add(ice);
  let aura = null;
  if (kind === 'boss') { aura = mesh(new THREE.RingGeometry(10, 13, 32), new THREE.MeshBasicMaterial({color: '#b26bff', transparent: true, opacity: .5, side: THREE.DoubleSide, depthWrite: false}), {rx: -Math.PI / 2, y: 1, cast: false}); root.add(aura); }

  return addStatus({type: 'humanoid', root, body, head, legs, arms, flashMats, ice, aura, shieldMesh, style: st, height: 28 * st.scale, baseColors: flashMats.map(m => m.color.clone())}, 28 * st.scale);
}

const ICE = new THREE.Color('#9fd8ff'), RAGE = new THREE.Color('#ff4a2a');
export function animateEnemy(model, e, time, dt, moving) {
  const {style, legs, arms, body} = model;
  const frozen = e.frozen > 0, slowed = e.slowAmt > 0 || frozen;
  const speedFactor = frozen ? 0 : 1 - (e.slowAmt ?? 0);
  if (model.type === 'bat') {
    model.walk = (model.walk ?? e.phase) + dt * (frozen ? 0 : 18);
    const flap = Math.sin(model.walk);
    arms[0].rotation.z = flap * .9; arms[1].rotation.z = -flap * .9;
    body.position.y = flap * 1.2;
  } else if (model.type === 'spider') {
    model.walk = (model.walk ?? e.phase) + (moving ? dt * speedFactor / style.cadence * Math.PI : 0);
    legs.forEach((leg, i) => { leg.rotation.x = Math.sin(model.walk + i * 1.3) * .35; leg.position.y = 7 + Math.max(0, Math.sin(model.walk + i * 1.3)) * 1.2; });
    body.position.y = Math.abs(Math.sin(model.walk * 2)) * .6;
  } else {
    model.walk = (model.walk ?? e.phase) + (moving ? dt * speedFactor / style.cadence * Math.PI : 0);
    const s = Math.sin(model.walk), swing = s * style.stride;
    model.attack = Math.max(0, (model.attack ?? 0) - dt * 3);
    const strike = Math.sin(model.attack * Math.PI) * 1.6;
    legs[0].rotation.x = swing; legs[1].rotation.x = -swing;
    arms[0].rotation.x = -swing * .8; arms[1].rotation.x = swing * .8 - strike;
    body.position.y = Math.abs(Math.cos(model.walk)) * 1.6;
    body.rotation.z = s * .05;
    if (model.shieldMesh) model.shieldMesh.visible = e.shield > 0;
  }
  model.flash = Math.max(0, (model.flash ?? 0) - dt);
  model.flashMats.forEach((m, i) => {
    m.emissive.setScalar(model.flash > 0 ? model.flash / .12 * .45 : 0);
    m.color.copy(model.baseColors[i]);
    if (slowed) m.color.lerp(ICE, frozen ? .55 : .3);
    if (e.enraged) { m.color.lerp(RAGE, .35 + Math.sin(time * 10) * .1); m.emissive.lerp(RAGE, .25); }
  });
  if (model.ice) { model.ice.visible = slowed && !frozen; if (model.ice.visible) model.ice.rotation.z += dt * 2; }
  model.iceBlock.visible = frozen;
  model.hex.visible = e.hexTime > 0;
  if (model.hex.visible) { model.hex.rotation.y += dt * 3; model.hex.position.y += Math.sin(time * 4) * .02; }
  if (model.aura) { model.aura.rotation.z += dt * (e.enraged ? 4 : 1); model.aura.material.opacity = .35 + Math.sin(time * 4) * .15; model.aura.material.color.set(e.enraged ? '#ff4a2a' : '#b26bff'); }
}
