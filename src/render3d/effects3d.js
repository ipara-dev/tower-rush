// GPU-drawn particles (additive glow and soft smoke), shockwave rings, flash lights and floating text.
import * as THREE from 'three';
import {textTexture} from './kit.js';

const vertexShader = `
  attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
  varying float vAlpha; varying vec3 vColor; uniform float uScale;
  void main(){
    vAlpha = aAlpha; vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.);
    gl_PointSize = aSize * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const fragmentShader = `
  varying float vAlpha; varying vec3 vColor; uniform float uSoft;
  void main(){
    float d = length(gl_PointCoord - .5) * 2.;
    float a = smoothstep(1., uSoft, d) * vAlpha;
    if (a < .01) discard;
    gl_FragColor = vec4(vColor, a);
  }`;

function createPointPool(scene, capacity, additive) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(capacity * 3), col = new Float32Array(capacity * 3), size = new Float32Array(capacity), alpha = new Float32Array(capacity);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {uScale: {value: 600}, uSoft: {value: additive ? 0 : .2}},
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false; points.renderOrder = additive ? 5 : 4;
  scene.add(points);
  const list = [];
  const tmp = new THREE.Color();
  return {
    material,
    add(p) { if (list.length < capacity) list.push(p); },
    update(dt) {
      let n = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life -= dt;
        if (p.life <= 0) { list[i] = list[list.length - 1]; list.pop(); continue; }
        p.vy -= (p.gravity ?? 0) * dt;
        const drag = Math.exp(-(p.drag ?? 0) * dt);
        p.vx *= drag; p.vy *= drag; p.vz *= drag;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.floor !== false && p.y < .5) { p.y = .5; p.vy *= -.3; p.vx *= .6; p.vz *= .6; }
      }
      for (const p of list) {
        const t = 1 - p.life / p.maxLife;
        pos[n * 3] = p.x; pos[n * 3 + 1] = p.y; pos[n * 3 + 2] = p.z;
        tmp.set(p.color); if (p.colorEnd) tmp.lerp(p.colorEnd, t);
        col[n * 3] = tmp.r; col[n * 3 + 1] = tmp.g; col[n * 3 + 2] = tmp.b;
        size[n] = p.size + ((p.sizeEnd ?? p.size) - p.size) * t;
        alpha[n] = (p.alpha ?? 1) * (p.fadeIn ? Math.min(1, t * 6) : 1) * (1 - t ** (p.fadePow ?? 1.5));
        n++;
      }
      geo.setDrawRange(0, n);
      for (const k of ['position', 'aColor', 'aSize', 'aAlpha']) geo.attributes[k].needsUpdate = true;
    },
    clear() { list.length = 0; },
    get count() { return list.length; },
  };
}

export function createEffects3D(scene) {
  const glowPool = createPointPool(scene, 2600, true);
  const smokePool = createPointPool(scene, 900, false);
  const rand = (a, b) => a + Math.random() * (b - a);
  const C = c => new THREE.Color(c);

  // Shockwave rings on the ground
  const ringGeo = new THREE.RingGeometry(.82, 1, 40);
  const rings = Array.from({length: 16}, () => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide}));
    m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 3; scene.add(m);
    return {mesh: m, life: 0, maxLife: 1, radius: 1};
  });
  // A few reusable point lights for explosions and magic (fixed count avoids shader recompiles)
  const lights = Array.from({length: 4}, () => { const l = new THREE.PointLight('#ffb35c', 0, 220, 1.2); scene.add(l); return {light: l, life: 0, maxLife: 1, peak: 0}; });
  // Floating text sprites
  const texts = [];
  // Lightning: a pool of thin glowing segments re-aimed for each bolt
  const segGeo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).translate(0, .5, 0).rotateX(Math.PI / 2);
  const segments = Array.from({length: 72}, () => {
    const m = new THREE.Mesh(segGeo, new THREE.MeshBasicMaterial({color: '#e6dcff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false}));
    m.visible = false; m.renderOrder = 6; m.frustumCulled = false; scene.add(m);
    return {mesh: m, life: 0, maxLife: 1, width: 1};
  });
  const segA = new THREE.Vector3(), segB = new THREE.Vector3();

  const api = {
    spark(x, y, z, color, n = 10, speed = 60, opts = {}) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, up = rand(-.2, 1);
        glowPool.add({x, y, z, vx: Math.cos(a) * speed * rand(.3, 1), vy: up * speed, vz: Math.sin(a) * speed * rand(.3, 1),
          life: rand(.25, .6), maxLife: .6, size: rand(5, 9), sizeEnd: 1, color: C(color), gravity: opts.gravity ?? 120, drag: 2, ...opts});
      }
    },
    smoke(x, y, z, n = 6, opts = {}) {
      for (let i = 0; i < n; i++) smokePool.add({x: x + rand(-6, 6), y: y + rand(0, 6), z: z + rand(-6, 6), vx: rand(-12, 12), vy: rand(15, 35), vz: rand(-12, 12),
        life: rand(.8, 1.5), maxLife: 1.5, size: rand(18, 26), sizeEnd: rand(45, 70), color: C(opts.color ?? '#8a8a7a'), alpha: opts.alpha ?? .45, drag: 1.5, fadeIn: true, floor: false});
    },
    dust(x, z, n = 10, color = '#b9a679') {
      for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2; smokePool.add({x, y: 2, z, vx: Math.cos(a) * rand(30, 70), vy: rand(5, 20), vz: Math.sin(a) * rand(30, 70),
        life: rand(.5, 1), maxLife: 1, size: rand(12, 18), sizeEnd: rand(30, 40), color: C(color), alpha: .5, drag: 3, floor: false}); }
    },
    trail(x, y, z, color, size = 6, life = .35, opts = {}) { glowPool.add({x, y, z, vx: rand(-4, 4), vy: rand(-4, 4), vz: rand(-4, 4), life, maxLife: life, size, sizeEnd: size * .2, color: C(color), floor: false, ...opts}); },
    smokeTrail(x, y, z) { smokePool.add({x, y, z, vx: rand(-3, 3), vy: rand(4, 10), vz: rand(-3, 3), life: .7, maxLife: .7, size: 8, sizeEnd: 20, color: C('#7d7b6c'), alpha: .35, floor: false}); },
    ring(x, z, color, radius, life = .5, y = 1.2) {
      const r = rings.find(r => r.life <= 0) ?? rings[0];
      Object.assign(r, {life, maxLife: life, radius});
      r.mesh.material.color.set(color); r.mesh.position.set(x, y, z); r.mesh.visible = true;
    },
    flash(x, y, z, color, peak = 60, life = .25) {
      const l = lights.find(l => l.life <= 0) ?? lights.reduce((a, b) => a.life < b.life ? a : b);
      Object.assign(l, {life, maxLife: life, peak}); l.light.color.set(color); l.light.position.set(x, y, z);
    },
    text(x, y, z, str, color = '#ffe08a', {size = 12, life = 1.1, rise = 30} = {}) {
      const tex = textTexture(str, {color});
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: tex, transparent: true, depthTest: false, depthWrite: false}));
      sprite.scale.set(size * tex.userData.aspect, size, 1); sprite.position.set(x, y, z); sprite.renderOrder = 10;
      scene.add(sprite); texts.push({sprite, life, maxLife: life, rise});
    },
    // points: [{x, y, z}] in world space. Draws a jagged bolt with a bright core and soft halo.
    bolt(points, color = '#d9c6ff', life = .3) {
      const jag = [];
      points.forEach((q, i) => {
        if (i) { const a = points[i - 1]; for (let k = 1; k < 4; k++) jag.push({x: a.x + (q.x - a.x) * k / 4 + rand(-7, 7), y: a.y + (q.y - a.y) * k / 4 + rand(-5, 7), z: a.z + (q.z - a.z) * k / 4 + rand(-7, 7)}); }
        jag.push(q);
      });
      for (let i = 1; i < jag.length; i++) for (const [w, c] of [[1.1, '#ffffff'], [3.2, color]]) {
        const s = segments.find(s => s.life <= 0) ?? segments[0];
        segA.set(jag[i - 1].x, jag[i - 1].y, jag[i - 1].z); segB.set(jag[i].x, jag[i].y, jag[i].z);
        s.mesh.position.copy(segA); s.mesh.lookAt(segB); s.mesh.scale.set(w, w, segA.distanceTo(segB));
        s.mesh.material.color.set(c); s.mesh.visible = true; Object.assign(s, {life, maxLife: life, width: w});
      }
      const end = points[points.length - 1];
      api.flash(end.x, end.y + 10, end.z, color, 50, .2);
    },
    explosion(x, z, radius = 58) {
      api.flash(x, 20, z, '#ffb15a', 120, .3);
      api.ring(x, z, '#ffc27b', radius, .5);
      api.spark(x, 6, z, '#ffcf6a', 34, 120, {gravity: 160, size: 9});
      api.spark(x, 6, z, '#ff7a3d', 20, 80, {gravity: 140});
      api.smoke(x, 4, z, 9, {color: '#6e6b5f'});
      api.dust(x, z, 12, '#8d7a52');
    },
    update(dt) {
      glowPool.update(dt); smokePool.update(dt);
      for (const r of rings) {
        if (r.life <= 0) { r.mesh.visible = false; continue; }
        r.life -= dt; const t = 1 - r.life / r.maxLife;
        r.mesh.scale.setScalar(r.radius * (.2 + .8 * Math.sqrt(t))); r.mesh.material.opacity = 1 - t;
      }
      for (const s of segments) {
        if (s.life <= 0) { s.mesh.visible = false; continue; }
        s.life -= dt; const k = Math.max(0, s.life / s.maxLife);
        s.mesh.material.opacity = k * (Math.random() < .2 ? .4 : 1);
      }
      for (const l of lights) { l.life = Math.max(0, l.life - dt); l.light.intensity = l.peak * (l.life / l.maxLife) ** 2; }
      for (let i = texts.length - 1; i >= 0; i--) {
        const t = texts[i]; t.life -= dt;
        if (t.life <= 0) { scene.remove(t.sprite); t.sprite.material.dispose(); texts.splice(i, 1); continue; }
        const k = 1 - t.life / t.maxLife;
        t.sprite.position.y += t.rise * dt * (1 - k);
        t.sprite.material.opacity = k < .7 ? 1 : 1 - (k - .7) / .3;
      }
    },
    setScale(px) { glowPool.material.uniforms.uScale.value = px; smokePool.material.uniforms.uScale.value = px; },
    clear() { glowPool.clear(); smokePool.clear(); for (const s of segments) { s.life = 0; s.mesh.visible = false; } for (const t of texts) scene.remove(t.sprite); texts.length = 0; },
    get count() { return glowPool.count + smokePool.count; },
  };
  return api;
}
