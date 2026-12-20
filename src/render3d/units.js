// Procedural models for the player's units: barracks soldiers, rangers and militia, plus rally flags.
import * as THREE from 'three';
import {mat, glow, mesh} from './kit.js';

const LOOK = {
  soldier: {tunic: '#7d8fa0', helm: '#aab4bc', trim: '#c9a24a', scale: 1.5},
  shieldwall: {tunic: '#5e6f80', helm: '#c8d0d6', trim: '#e8c766', scale: 1.65},
  ranger: {tunic: '#4f7a3e', helm: '#3d5f2f', trim: '#a58a5a', scale: 1.5},
  militia: {tunic: '#a07a4c', helm: '#6b5236', trim: '#d8c49a', scale: 1.4},
};

export function buildSoldierModel(kind, heavy = false) {
  const look = LOOK[heavy ? 'shieldwall' : kind] ?? LOOK.soldier;
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const tunic = mat(look.tunic).clone(), skin = mat('#e2c09a').clone();
  body.add(mesh(new THREE.BoxGeometry(7, 8, 5), tunic, {y: 11}));
  body.add(mesh(new THREE.BoxGeometry(7.4, 1.4, 5.4), mat('#5b4630'), {y: 7.6}));
  const head = new THREE.Group(); head.position.y = 18; body.add(head);
  head.add(mesh(new THREE.SphereGeometry(3.3, 8, 6), skin));
  if (kind === 'ranger') head.add(mesh(new THREE.ConeGeometry(4, 6, 7), mat(look.helm), {y: 2.4}));
  else if (kind === 'militia') head.add(mesh(new THREE.CylinderGeometry(4.6, 4.6, .8, 10), mat('#c9b07a'), {y: 1.8}));
  else {
    head.add(mesh(new THREE.SphereGeometry(3.7, 8, 5, 0, Math.PI * 2, 0, 1.7), mat(look.helm, {metalness: .5, roughness: .4}), {y: .4}));
    head.add(mesh(new THREE.BoxGeometry(.8, 3.2, 1.2), mat(look.trim), {y: 3.6}));
  }
  const limb = (x, y, len, w, material) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
    pivot.add(mesh(new THREE.BoxGeometry(w, len, w), material, {y: -len / 2}));
    body.add(pivot); return pivot;
  };
  const legs = [limb(-1.9, 7.2, 7, 2.6, mat('#3e3a30')), limb(1.9, 7.2, 7, 2.6, mat('#3e3a30'))];
  const arms = [limb(-4.6, 14.5, 7, 2.2, tunic), limb(4.6, 14.5, 7, 2.2, tunic)];
  let weapon;
  if (kind === 'ranger') {
    weapon = new THREE.Group();
    weapon.add(mesh(new THREE.TorusGeometry(5, .45, 4, 12, Math.PI), mat('#5a4329'), {rz: -Math.PI / 2}));
    weapon.add(mesh(new THREE.CylinderGeometry(.15, .15, 10, 3), mat('#efe6c8')));
    weapon.position.set(0, -7, 2); weapon.rotation.y = Math.PI / 2; arms[0].add(weapon);
    body.add(mesh(new THREE.CylinderGeometry(1.4, 1.4, 7, 6), mat('#6b5236'), {x: 2, y: 13, z: -3.2, rx: .3}));
  } else if (kind === 'militia') {
    weapon = new THREE.Group();
    weapon.add(mesh(new THREE.CylinderGeometry(.5, .5, 16, 4), mat('#6b5236')));
    for (const x of [-1.2, 0, 1.2]) weapon.add(mesh(new THREE.ConeGeometry(.35, 3, 3), mat('#b8bcb4', {metalness: .6}), {x, y: 9.2}));
    weapon.position.set(0, -6, 2); weapon.rotation.x = 1.1; arms[1].add(weapon);
  } else {
    weapon = mesh(new THREE.BoxGeometry(.9, 10, 1.6), mat('#dfe4e8', {metalness: .7, roughness: .25}), {y: -10, z: 1.5, rx: 1.3});
    arms[1].add(weapon);
    const shield = new THREE.Group();
    shield.add(mesh(new THREE.CylinderGeometry(heavy ? 5.6 : 4.2, heavy ? 5.6 : 4.2, 1, heavy ? 4 : 10), mat(heavy ? '#6a7a88' : '#8a5a3a'), {rz: Math.PI / 2, ry: heavy ? Math.PI / 4 : 0}));
    shield.add(mesh(new THREE.SphereGeometry(1.2, 6, 4), mat(look.trim, {metalness: .6}), {x: -.6}));
    shield.position.set(-1.6, -4.5, 2.4); shield.rotation.y = Math.PI / 2; arms[0].add(shield);
  }
  root.scale.setScalar(look.scale);
  return {root, body, legs, arms, weapon, flashMats: [tunic, skin], baseColors: [tunic.color.clone(), skin.color.clone()], height: 22 * look.scale, kind};
}

export function animateSoldier(model, s, time, dt, moving) {
  model.walk = (model.walk ?? s.id) + (moving ? dt * 11 : 0);
  const sw = moving ? Math.sin(model.walk) * .8 : 0;
  model.legs[0].rotation.x = sw; model.legs[1].rotation.x = -sw;
  model.attack = Math.max(0, (model.attack ?? 0) - dt * 4);
  const strike = Math.sin(model.attack * Math.PI) * 1.8;
  model.arms[1].rotation.x = -sw * .6 - strike - (s.target && model.kind !== 'ranger' ? .5 : 0);
  model.arms[0].rotation.x = sw * .6 + (model.kind === 'ranger' ? -1.4 * (s.target ? 0 : 1) : -.3);
  model.body.position.y = moving ? Math.abs(Math.cos(model.walk)) * 1.2 : Math.sin(time * 2 + s.id) * .2;
  model.flash = Math.max(0, (model.flash ?? 0) - dt);
  model.flashMats.forEach((m, i) => { m.color.copy(model.baseColors[i]); if (model.flash > 0) m.color.lerp(new THREE.Color('#ff6a5a'), model.flash / .15 * .6); });
}

// A small banner on a pole that marks a barracks rally point.
export function buildRallyFlag(color) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(.7, .9, 30, 5), mat('#5b4a35'), {y: 15}));
  const cloth = mesh(new THREE.PlaneGeometry(14, 9, 4, 1), mat(color, {side: THREE.DoubleSide}).clone(), {x: 7, y: 25});
  g.add(cloth);
  g.add(mesh(new THREE.SphereGeometry(1.4, 6, 4), glow('#ffe08a', 1.4), {y: 31, cast: false}));
  const ring = mesh(new THREE.RingGeometry(20, 23, 36), new THREE.MeshBasicMaterial({color, transparent: true, opacity: .5, depthWrite: false, side: THREE.DoubleSide}), {rx: -Math.PI / 2, y: 1.4, cast: false});
  g.add(ring);
  return {group: g, cloth, ring};
}
export function animateRallyFlag(flag, time, selected) {
  const pos = flag.cloth.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i) + 7; pos.setZ(i, Math.sin(time * 6 - x * .4) * x * .12); }
  pos.needsUpdate = true;
  flag.ring.visible = selected;
  flag.ring.rotation.z = time * .6;
  flag.group.scale.setScalar(selected ? 1.1 : .85);
}
