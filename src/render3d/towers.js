// Procedural low-poly tower models, one builder per tower type, with level-dependent detail.
// Each model exposes animated parts the renderer drives: turret yaw, recoil, crystal pulse, etc.
import * as THREE from 'three';
import {mat, glow, mesh} from './kit.js';

const STONE = '#c2bea2', STONE_DARK = '#93998a', WOOD = '#7a5d3b', WOOD_DARK = '#5a4329', METAL = '#3c4540', GOLD = '#e8c766';

function pedestal(group, level, color) {
  group.add(mesh(new THREE.CylinderGeometry(25, 28, 6, 8), mat(STONE_DARK), {y: 3}));
  group.add(mesh(new THREE.CylinderGeometry(22, 25, 3, 8), mat(STONE), {y: 7}));
  // Level pips on the front of the pedestal
  for (let i = 0; i < level; i++) group.add(mesh(new THREE.OctahedronGeometry(2.4), glow(GOLD, .9), {x: (i - (level - 1) / 2) * 7, y: 4.5, z: 27, cast: false}));
  // Coloured trim ring for quick identification
  group.add(mesh(new THREE.TorusGeometry(23.5, 1, 4, 16), mat(color, {roughness: .5}), {y: 8.6, rx: Math.PI / 2, cast: false}));
}

function person(color, s = 1) {
  const p = new THREE.Group();
  p.add(mesh(new THREE.CylinderGeometry(2.4, 3, 7, 6), mat(color), {y: 3.5}));
  p.add(mesh(new THREE.SphereGeometry(2.4, 7, 5), mat('#e2c09a'), {y: 9}));
  p.add(mesh(new THREE.ConeGeometry(3, 3.6, 6), mat('#4e6b3a'), {y: 11.8}));
  const bow = new THREE.Group();
  bow.add(mesh(new THREE.TorusGeometry(4.2, .45, 4, 10, Math.PI), mat(WOOD_DARK), {rz: -Math.PI / 2}));
  bow.add(mesh(new THREE.CylinderGeometry(.15, .15, 8.4, 3), mat('#efe6c8'), {x: 0}));
  bow.position.set(0, 6.5, 3.2); bow.rotation.y = Math.PI / 2;
  p.add(bow);
  p.scale.setScalar(s);
  return {group: p, bow};
}

const builders = [
  // Archer Tower: square stone keep with a timber fighting platform and archers who track targets.
  function archer(level, color) {
    const g = new THREE.Group(), h = 34 + level * 6, parts = {};
    pedestal(g, level, color);
    g.add(mesh(new THREE.CylinderGeometry(14, 18, h, 4), mat(STONE), {y: 9 + h / 2, ry: Math.PI / 4}));
    for (let i = 0; i < 3; i++) g.add(mesh(new THREE.BoxGeometry(2.5, 6, 2), mat('#3b3328'), {y: 18 + i * 10, z: 12.6 - i * .4}));
    const top = 9 + h;
    g.add(mesh(new THREE.BoxGeometry(40, 5, 40), mat(WOOD), {y: top + 2.5}));
    for (const [x, z] of [[-18, -18], [18, -18], [-18, 18], [18, 18]]) g.add(mesh(new THREE.BoxGeometry(4, 12, 4), mat(WOOD_DARK), {x, y: top + 8, z}));
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
      g.add(mesh(new THREE.BoxGeometry(i % 2 ? 4 : 40, 4, i % 2 ? 40 : 4), mat(WOOD), {x: i === 1 ? 18 * s : i === 3 ? -18 * s : 0, y: top + 7, z: i === 0 ? 18 * s : i === 2 ? -18 * s : 0}));
    }
    if (level >= 2) {
      g.add(mesh(new THREE.ConeGeometry(31, 20, 4), mat('#8a4b36'), {y: top + 27, ry: Math.PI / 4}));
      for (const [x, z] of [[-18, -18], [18, -18], [-18, 18], [18, 18]]) g.add(mesh(new THREE.BoxGeometry(2.5, 16, 2.5), mat(WOOD_DARK), {x, y: top + 14, z}));
    }
    if (level >= 3) {
      g.add(mesh(new THREE.CylinderGeometry(.6, .6, 18, 4), mat(WOOD_DARK), {y: top + 44}));
      const flag = mesh(new THREE.PlaneGeometry(12, 7), mat(color, {side: THREE.DoubleSide}), {x: 6, y: top + 49});
      g.add(flag); parts.flag = flag;
    }
    parts.head = new THREE.Group(); parts.head.position.y = top + 5; g.add(parts.head);
    parts.archers = [];
    const spots = [[0, 0], [-8, 4], [8, -4]].slice(0, level);
    for (const [x, z] of spots) { const a = person('#3f6a46', 1.1); a.group.position.set(x, 0, z); parts.head.add(a.group); parts.archers.push(a); }
    return {group: g, parts, top: top + 14};
  },

  // Arcane Spire: round tower, violet roof and a floating crystal surrounded by orbiting runes.
  function arcane(level, color) {
    const g = new THREE.Group(), h = 40 + level * 6, parts = {};
    pedestal(g, level, color);
    g.add(mesh(new THREE.CylinderGeometry(12, 16, h, 10), mat(STONE), {y: 9 + h / 2}));
    for (let i = 0; i < 3; i++) g.add(mesh(new THREE.TorusGeometry(13.5 - i * 1.1, 1, 4, 14), mat('#7b6a96'), {y: 16 + i * h / 3.2, rx: Math.PI / 2}));
    g.add(mesh(new THREE.BoxGeometry(5, 9, 2), glow('#c9a8ff', .8), {y: 24, z: 14.5, cast: false}));
    const top = 9 + h;
    g.add(mesh(new THREE.CylinderGeometry(18, 13, 5, 10), mat('#6c5d86'), {y: top + 2}));
    g.add(mesh(new THREE.ConeGeometry(18, 26 + level * 3, 10), mat('#65577c'), {y: top + 17 + level * 1.5}));
    const crystalY = top + 40 + level * 3;
    parts.crystal = new THREE.Group(); parts.crystal.position.y = crystalY; parts.crystalBase = crystalY;
    const crystalMat = glow(color, 1.4).clone();
    parts.crystal.add(mesh(new THREE.OctahedronGeometry(6 + level * 1.2), crystalMat, {s: [1, 1.6, 1], cast: false}));
    parts.crystalMat = crystalMat;
    g.add(parts.crystal);
    parts.runes = new THREE.Group(); parts.runes.position.y = crystalY - 4; g.add(parts.runes);
    for (let i = 0; i < (level - 1) * 2 + 1; i++) {
      const a = i / ((level - 1) * 2 + 1) * Math.PI * 2;
      parts.runes.add(mesh(new THREE.BoxGeometry(3, 4.5, 1.2), glow('#e3d2ff', 1.6), {x: Math.cos(a) * 14, z: Math.sin(a) * 14, ry: -a, cast: false}));
    }
    if (level >= 3) parts.runes.add(mesh(new THREE.TorusGeometry(17, .6, 4, 32), glow(color, 1.2), {rx: Math.PI / 2, cast: false}));
    return {group: g, parts, top: crystalY};
  },

  // Bombard Tower: squat drum tower with a turning cannon that recoils when it fires.
  function bombard(level, color) {
    const g = new THREE.Group(), h = 24 + level * 4, parts = {};
    pedestal(g, level, color);
    g.add(mesh(new THREE.CylinderGeometry(19, 22, h, 12), mat(STONE), {y: 9 + h / 2}));
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.add(mesh(new THREE.BoxGeometry(5, 6, 4), mat(STONE), {x: Math.cos(a) * 18, y: 12 + h, z: Math.sin(a) * 18, ry: -a})); }
    const top = 9 + h;
    g.add(mesh(new THREE.CylinderGeometry(16, 16, 2, 12), mat(WOOD), {y: top + 1}));
    parts.head = new THREE.Group(); parts.head.position.y = top + 2; g.add(parts.head);
    parts.head.add(mesh(new THREE.BoxGeometry(14, 6, 16), mat(WOOD_DARK), {y: 3}));
    for (const x of [-7.5, 7.5]) parts.head.add(mesh(new THREE.CylinderGeometry(4, 4, 2, 8), mat(WOOD), {x, y: 3, z: -4, rz: Math.PI / 2}));
    parts.pitch = new THREE.Group(); parts.pitch.position.set(0, 9, 0); parts.pitch.rotation.x = -.28; parts.head.add(parts.pitch);
    parts.barrel = new THREE.Group(); parts.pitch.add(parts.barrel);
    const r = 4.5 + level * .7, len = 26 + level * 3;
    parts.barrel.add(mesh(new THREE.CylinderGeometry(r * .85, r * 1.15, len, 10), mat(METAL, {metalness: .5, roughness: .45}), {z: len / 2 - 6, rx: Math.PI / 2}));
    parts.barrel.add(mesh(new THREE.TorusGeometry(r * .95, 1.2, 5, 12), mat(level >= 3 ? GOLD : '#59625c', {metalness: .6, roughness: .35}), {z: len - 6}));
    for (let i = 1; i < level; i++) parts.barrel.add(mesh(new THREE.TorusGeometry(r * 1.05, .9, 4, 12), mat('#59625c', {metalness: .6}), {z: i * 7}));
    parts.barrel.add(mesh(new THREE.SphereGeometry(r * 1.1, 8, 6), mat(METAL, {metalness: .5, roughness: .45}), {z: -6}));
    parts.muzzle = new THREE.Object3D(); parts.muzzle.position.z = len - 4; parts.barrel.add(parts.muzzle);
    // A small stack of cannonballs
    for (const [x, z, y] of [[-11, 8, 0], [-8, 11, 0], [-9.5, 9.5, 3.5]]) parts.head.add(mesh(new THREE.SphereGeometry(2.6, 7, 5), mat(METAL), {x, y: y + 2.6, z}));
    return {group: g, parts, top: top + 12};
  },

  // Frost Obelisk: an ice crystal spire with orbiting shards and a glowing core.
  function frost(level, color) {
    const g = new THREE.Group(), parts = {};
    pedestal(g, level, color);
    g.add(mesh(new THREE.CylinderGeometry(17, 21, 8, 6), mat('#e8f1f0'), {y: 13}));
    const iceMat = new THREE.MeshStandardMaterial({color: '#bfe9ee', emissive: '#4fb3c4', emissiveIntensity: .35, roughness: .15, metalness: .1, flatShading: true, transparent: true, opacity: .88});
    const h = 54 + level * 8;
    g.add(mesh(new THREE.ConeGeometry(12, h, 5), iceMat, {y: 17 + h / 2}));
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + .4; g.add(mesh(new THREE.ConeGeometry(5, 18 + (i % 2) * 8, 4), iceMat, {x: Math.cos(a) * 12, y: 22, z: Math.sin(a) * 12, rz: Math.cos(a) * -.35, rx: Math.sin(a) * .35})); }
    parts.core = mesh(new THREE.OctahedronGeometry(4 + level), glow('#d8fbff', 2).clone(), {y: 17 + h * .38, cast: false});
    parts.coreMat = parts.core.material;
    g.add(parts.core);
    parts.iceMat = iceMat;
    parts.shards = new THREE.Group(); parts.shards.position.y = 17 + h * .55; g.add(parts.shards);
    const n = level === 1 ? 0 : level === 2 ? 3 : 5;
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; parts.shards.add(mesh(new THREE.OctahedronGeometry(3), glow(color, 1.3), {x: Math.cos(a) * 20, z: Math.sin(a) * 20, s: [.7, 1.6, .7], cast: false})); }
    return {group: g, parts, top: 17 + h * .7};
  },

  // Barracks: a timber hall on a stone footing, a red roof and a banner. Soldiers are separate units.
  function barracks(level, color) {
    const g = new THREE.Group(), parts = {};
    pedestal(g, Math.min(level, 3), color);
    const wall = level >= 2 ? STONE : WOOD;
    g.add(mesh(new THREE.BoxGeometry(36, 18, 28), mat(wall), {y: 18}));
    for (const x of [-17, 17]) for (const z of [-13, 13]) g.add(mesh(new THREE.BoxGeometry(3.4, 20, 3.4), mat(WOOD_DARK), {x, y: 19, z}));
    g.add(mesh(new THREE.BoxGeometry(38, 2.4, 30), mat(WOOD_DARK), {y: 27.5}));
    const roof = new THREE.CylinderGeometry(0, 24, 18, 4, 1).rotateY(Math.PI / 4).scale(1.1, 1, .85);
    g.add(mesh(roof, mat(level >= 3 ? '#a8432f' : '#9b4a36'), {y: 37.5}));
    if (level >= 3) g.add(mesh(new THREE.BoxGeometry(2, 2, 34), mat(GOLD, {metalness: .6, roughness: .35}), {y: 46.5, rx: 0}));
    g.add(mesh(new THREE.BoxGeometry(9, 13, 1.2), mat('#3b2a1c'), {y: 15.5, z: 14.4}));
    g.add(mesh(new THREE.CylinderGeometry(4.5, 4.5, 1.2, 10, 1, false, 0, Math.PI), mat('#3b2a1c'), {y: 22, z: 14.4, rx: Math.PI / 2, rz: Math.PI / 2}));
    // Crossed swords over the door
    for (const sgn of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(1, 12, .8), mat('#dfe4e8', {metalness: .7, roughness: .3}), {y: 30, z: 15.4, rz: sgn * .7}));
    // Weapon rack and training dummy
    for (let i = 0; i < level + 1; i++) g.add(mesh(new THREE.CylinderGeometry(.5, .5, 14, 4), mat('#6b5236'), {x: -22, y: 15, z: -8 + i * 4, rz: .25}));
    g.add(mesh(new THREE.CylinderGeometry(.8, .8, 14, 5), mat(WOOD_DARK), {x: 22, y: 16, z: 6}));
    g.add(mesh(new THREE.CylinderGeometry(3, 3, 7, 7), mat('#c9b07a'), {x: 22, y: 19, z: 6}));
    g.add(mesh(new THREE.CylinderGeometry(.6, .6, 28, 5), mat(WOOD_DARK), {x: 14, y: 44, z: -8}));
    const flag = mesh(new THREE.PlaneGeometry(13, 8), mat(color, {side: THREE.DoubleSide}), {x: 20.5, y: 53, z: -8});
    g.add(flag); parts.flag = flag;
    return {group: g, parts, top: 46};
  },
];

// Gilded ornaments that make each specialization readable at a glance.
function decorate(model, type, specId) {
  const g = model.group, p = model.parts, top = model.top;
  g.add(mesh(new THREE.TorusGeometry(26.5, 1.3, 5, 24), glow(GOLD, .9), {y: 9.5, rx: Math.PI / 2, cast: false}));
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.PI / 4; g.add(mesh(new THREE.ConeGeometry(2.2, 7, 4), glow(GOLD, .7), {x: Math.cos(a) * 26.5, y: 13, z: Math.sin(a) * 26.5, cast: false})); }
  const add = (geo, material, o) => { const m = mesh(geo, material, o); g.add(m); return m; };
  switch (specId) {
    case 'longbow':
      add(new THREE.CylinderGeometry(.8, .8, 34, 5), mat(WOOD_DARK), {y: top + 26});
      p.flag2 = add(new THREE.PlaneGeometry(8, 26, 1, 4), mat('#2f5a3a', {side: THREE.DoubleSide}), {x: 4.5, y: top + 28});
      add(new THREE.OctahedronGeometry(3), glow('#ffe7b0', 2), {y: top + 45, cast: false});
      break;
    case 'volley':
      for (const [x, z] of [[-14, 14], [14, 14], [14, -14], [-14, -14]]) for (let i = 0; i < 3; i++) add(new THREE.CylinderGeometry(.35, .35, 12, 3), mat('#8a6a40'), {x: x + i, y: top - 2, z, rz: .15});
      break;
    case 'storm':
      add(new THREE.CylinderGeometry(.6, 1.2, 26, 5), mat('#59625c', {metalness: .7, roughness: .3}), {y: top + 18});
      p.stormOrb = add(new THREE.IcosahedronGeometry(5, 1), glow('#e2d4ff', 3).clone(), {y: top + 33, cast: false});
      break;
    case 'hex':
      p.hexRing = new THREE.Group(); p.hexRing.position.y = top - 2; g.add(p.hexRing);
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; p.hexRing.add(mesh(new THREE.TetrahedronGeometry(3), glow('#b070ff', 2), {x: Math.cos(a) * 24, z: Math.sin(a) * 24, cast: false})); }
      p.hexRing.add(mesh(new THREE.TorusGeometry(24, .5, 4, 6), glow('#8a4ad8', 1.6), {rx: Math.PI / 2, cast: false}));
      break;
    case 'mortar':
      if (p.barrel) p.barrel.scale.set(1.35, 1.35, .8);
      if (p.pitch) p.pitch.rotation.x = -.75;
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; add(new THREE.BoxGeometry(6, 8, 6), mat(STONE_DARK), {x: Math.cos(a) * 21, y: top - 8, z: Math.sin(a) * 21, ry: -a}); }
      break;
    case 'fire':
      p.flames = [];
      for (const [x, z] of [[-15, 15], [15, 15], [15, -15], [-15, -15]]) {
        add(new THREE.CylinderGeometry(3, 2, 4, 6), mat(METAL), {x, y: top - 8, z});
        const f = add(new THREE.ConeGeometry(2.6, 8, 5), glow('#ff8a3a', 3.2).clone(), {x, y: top - 2, z, cast: false}); p.flames.push(f);
      }
      break;
    case 'glacier':
      p.glacierRing = new THREE.Group(); p.glacierRing.position.y = top; g.add(p.glacierRing);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; p.glacierRing.add(mesh(new THREE.ConeGeometry(3, 14, 4), glow('#bff3ff', 1.6), {x: Math.cos(a) * 28, z: Math.sin(a) * 28, rz: Math.PI, cast: false})); }
      break;
    case 'rime':
      add(new THREE.ConeGeometry(4, 40, 4), glow('#d8fbff', 1.8), {y: top + 42, cast: false});
      break;
    case 'shieldwall':
      for (const [x, z, ry] of [[0, 14.6, 0], [-18.6, 0, Math.PI / 2], [18.6, 0, -Math.PI / 2]]) {
        for (const off of [-9, 9]) add(new THREE.CylinderGeometry(4.6, 4.6, 1, 4), mat('#6a7a88', {metalness: .5, roughness: .4}), {x: x + (ry ? 0 : off), y: 22, z: z + (ry ? off : 0), rx: Math.PI / 2, ry, rz: Math.PI / 4});
      }
      break;
    case 'rangers':
      add(new THREE.PlaneGeometry(6, 14), mat('#3f6a3a', {side: THREE.DoubleSide}), {x: -12, y: 22, z: 14.5});
      add(new THREE.PlaneGeometry(6, 14), mat('#3f6a3a', {side: THREE.DoubleSide}), {x: 12, y: 22, z: 14.5});
      break;
  }
  return model;
}

export function buildTowerModel(type, level, color, specId = null) {
  const model = builders[type](Math.min(level, 3), color);
  return specId ? decorate(model, type, specId) : model;
}

// Per-frame animation for a tower model. `state` carries fire timers set by the renderer.
export function animateTower(model, type, state, time, dt) {
  const p = model.parts;
  state.fire = Math.max(0, (state.fire ?? 0) - dt);
  const f = state.fire / .25; // 1 right after firing, 0 at rest
  if (p.head) p.head.rotation.y = state.smoothYaw ?? state.yaw ?? 0;
  if (p.flag) p.flag.rotation.y = Math.sin(time * 3 + state.seed) * .3;
  if (p.flag2) p.flag2.rotation.y = Math.sin(time * 2 + state.seed) * .25;
  if (p.stormOrb) { p.stormOrb.rotation.y += dt * 3; p.stormOrb.material.emissiveIntensity = 2.5 + f * 6 + (Math.random() < .08 ? 3 : 0); }
  if (p.hexRing) { p.hexRing.rotation.y -= dt * (1 + f * 4); p.hexRing.position.y = model.top - 2 + Math.sin(time * 2) * 2; }
  if (p.flames) p.flames.forEach((fl, i) => { fl.scale.set(1, 1 + Math.sin(time * 14 + i * 2) * .25, 1); fl.material.emissiveIntensity = 3 + Math.sin(time * 20 + i) * .8; });
  if (p.glacierRing) { p.glacierRing.rotation.y += dt * .5; p.glacierRing.position.y = model.top + Math.sin(time * 1.5) * 3; }
  if (type === 0) for (const a of p.archers) a.bow.scale.z = 1 + f * .4;
  if (type === 1) {
    p.crystal.position.y = p.crystalBase + Math.sin(time * 2 + state.seed) * 2.5;
    p.crystal.rotation.y += dt * (1 + f * 8);
    p.crystalMat.emissiveIntensity = 1.4 + f * 4 + Math.sin(time * 4) * .2;
    p.crystal.scale.setScalar(1 + f * .25);
    p.runes.rotation.y -= dt * (.8 + f * 4);
  }
  if (type === 2) p.barrel.position.z = -f * 6;
  if (type === 3) {
    p.shards.rotation.y += dt * (.9 + f * 5);
    p.coreMat.emissiveIntensity = 2 + f * 5 + Math.sin(time * 3 + state.seed) * .4;
    p.core.rotation.y += dt * 2;
    p.iceMat.emissiveIntensity = .35 + f * .9;
  }
}
